import type { AggregateKind, AggregateRow, Json } from "./define.ts"

/**
 * Marks a path that did not exist, such as a step that was just added. JSON has no `undefined`,
 * so no user value can look absent, and a stored receipt records absence by leaving the key out.
 */
export type Absent = undefined
export const ABSENT: Absent = undefined

/**
 * "title", "closure.reason", "steps[st_9x2].done". Keyed collections use the entity id,
 * never an array index, so a path survives reordering and concurrent appends.
 */
export type FieldPath = string

export type FieldChange = {
  readonly path: FieldPath
  readonly before: Json | Absent
  readonly after: Json | Absent
}

export type RowChange =
  | { readonly kind: "created"; readonly after: Json }
  | { readonly kind: "updated"; readonly fields: readonly FieldChange[] }

/** One row's part of a receipt, derived by diffing and never declared by a command. */
export type Touched = {
  readonly aggregate: string
  readonly id: string
  readonly change: RowChange
}

type JsonObject = { readonly [key: string]: Json }

export function isAbsent(value: Json | Absent): value is Absent {
  return value === undefined
}

export function jsonEqual(a: Json | Absent, b: Json | Absent): boolean {
  if (a === b) return true
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((item, i) => jsonEqual(item, b[i] as Json))
  }
  const ak = Object.keys(a)
  const bo = b as JsonObject
  return (
    ak.length === Object.keys(bo).length &&
    ak.every((k) => k in bo && jsonEqual((a as JsonObject)[k] as Json, bo[k] as Json))
  )
}

/**
 * The field changes between two versions of a row, volatile columns left out.
 * A null `before` means the row was created. Returns null when nothing changed.
 */
export function diffRow<A extends AggregateRow>(
  kind: AggregateKind<A>,
  before: A | null,
  after: A,
): Touched | null {
  if (before === null)
    return { aggregate: kind.name, id: after.id, change: { kind: "created", after: toJson(after) } }
  const fields = diffFields(kind, before, after)
  return fields.length === 0
    ? null
    : { aggregate: kind.name, id: after.id, change: { kind: "updated", fields } }
}

export function diffFields<A extends AggregateRow>(
  kind: AggregateKind<A>,
  before: A,
  after: A,
): FieldChange[] {
  const out: FieldChange[] = []
  const b = toJson(before) as JsonObject
  const a = toJson(after) as JsonObject
  for (const key of unionKeys(b, a)) {
    if (kind.volatile.includes(key)) continue
    const bv = key in b ? (b[key] as Json) : ABSENT
    const av = key in a ? (a[key] as Json) : ABSENT
    if (kind.keyed.includes(key) && Array.isArray(bv) && Array.isArray(av))
      diffKeyed(key, bv, av, out)
    else diffValue(key, bv, av, out)
  }
  return out
}

/** The value a path reads in a row, or ABSENT. */
export function readPath(row: Json, path: FieldPath): Json | Absent {
  let node: Json | Absent = row
  for (const { key, id } of parsePath(path)) {
    if (!isObject(node) || !(key in node)) return ABSENT
    node = node[key] as Json
    if (id !== undefined) {
      if (!Array.isArray(node)) return ABSENT
      const entry: Json | undefined = node.find((e) => isObject(e) && e.id === id)
      if (entry === undefined) return ABSENT
      node = entry
    }
  }
  return node
}

/** Writes each change's `before` (back) or `after` (forward) into a copy of the row. */
export function writePaths<A extends AggregateRow>(
  row: A,
  changes: readonly FieldChange[],
  direction: "back" | "forward",
): A {
  let next = toJson(row)
  for (const change of changes) {
    next = writeAt(
      next,
      parsePath(change.path),
      direction === "back" ? change.before : change.after,
    )
  }
  return next as unknown as A
}

export function toJson(row: AggregateRow): Json {
  return row as unknown as Json
}

function diffValue(
  path: string,
  before: Json | Absent,
  after: Json | Absent,
  out: FieldChange[],
): void {
  if (isObject(before) && isObject(after) && !isAbsent(before) && !isAbsent(after)) {
    for (const key of unionKeys(before, after)) {
      diffValue(
        `${path}.${key}`,
        key in before ? (before[key] as Json) : ABSENT,
        key in after ? (after[key] as Json) : ABSENT,
        out,
      )
    }
    return
  }
  if (!jsonEqual(before, after)) out.push({ path, before, after })
}

function diffKeyed(
  key: string,
  before: readonly Json[],
  after: readonly Json[],
  out: FieldChange[],
): void {
  const b = byId(before)
  const a = byId(after)
  for (const id of new Set([...b.keys(), ...a.keys()])) {
    diffValue(`${key}[${id}]`, b.get(id) ?? ABSENT, a.get(id) ?? ABSENT, out)
  }
}

function byId(entries: readonly Json[]): Map<string, Json> {
  const map = new Map<string, Json>()
  for (const entry of entries) {
    if (isObject(entry) && typeof entry.id === "string") map.set(entry.id, entry)
  }
  return map
}

type Segment = { readonly key: string; readonly id: string | undefined }

function parsePath(path: FieldPath): Segment[] {
  return path.split(".").map((part) => {
    const match = /^([^[\]]+)(?:\[([^\]]+)\])?$/.exec(part)
    if (!match?.[1]) throw new Error(`bad receipt path: ${path}`)
    return { key: match[1], id: match[2] }
  })
}

function writeAt(node: Json, segments: readonly Segment[], value: Json | Absent): Json {
  const [head, ...rest] = segments
  if (!head) return value as Json
  const obj: { [key: string]: Json } = isObject(node) ? { ...node } : {}
  if (head.id === undefined) {
    if (rest.length === 0 && isAbsent(value)) delete obj[head.key]
    else obj[head.key] = writeAt(obj[head.key] ?? null, rest, value)
    return obj
  }
  const list = Array.isArray(obj[head.key]) ? [...(obj[head.key] as Json[])] : []
  const index = list.findIndex((e) => isObject(e) && e.id === head.id)
  if (rest.length === 0 && isAbsent(value)) {
    if (index >= 0) list.splice(index, 1)
  } else if (index >= 0) {
    list[index] = writeAt(list[index] as Json, rest, value)
  } else {
    list.push(writeAt({ id: head.id }, rest, value))
  }
  obj[head.key] = list
  return obj
}

function isObject(value: Json | Absent | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function unionKeys(a: JsonObject, b: JsonObject): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
}
