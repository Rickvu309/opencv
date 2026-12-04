import type { PaperDocJson } from "../../../../domain/paper/json.ts"

/**
 * A tab's unconfirmed steps and the confirmed document they apply to. Saved before every
 * send, so a crash, a closed tab or a 401 loses no typing: the next tab that opens the Paper
 * replays them on `doc` and rebases them like any other unconfirmed steps.
 */
export type PendingRecord = {
  readonly paperId: string
  readonly clientId: string
  readonly version: number
  readonly doc: PaperDocJson
  readonly steps: readonly unknown[]
  /** How many of this client's steps the server has confirmed, so seq never repeats. */
  readonly confirmed: number
  /** The server's refusal code. A refused record stays in this browser until discarded. */
  readonly refused?: string
}

export type PendingStore = {
  list(paperId: string): Promise<PendingRecord[]>
  save(record: PendingRecord): Promise<void>
  remove(paperId: string, clientId: string): Promise<void>
}

const DB = "opencv-paper"
const STORE = "pending"

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

let opened: Promise<IDBDatabase> | null = null
function database(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: ["paperId", "clientId"] })
      store.createIndex("paperId", "paperId")
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return opened
}

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return (await database()).transaction(STORE, mode).objectStore(STORE)
}

/**
 * The base document is stored as a JSON string, serialized once per base: cloning a string
 * into IndexedDB is a copy, while cloning the document's objects walks the whole tree on
 * every save.
 */
const docText = new WeakMap<object, string>()
function serialized(doc: PaperDocJson): string {
  let text = docText.get(doc)
  if (text === undefined) {
    text = JSON.stringify(doc)
    docText.set(doc, text)
  }
  return text
}

type StoredRecord = Omit<PendingRecord, "doc"> & { readonly doc: PaperDocJson | string }

export const indexedDbStore: PendingStore = {
  async list(paperId) {
    const stored: StoredRecord[] = await request(
      (await store("readonly")).index("paperId").getAll(paperId),
    )
    return stored.map((r) =>
      typeof r.doc === "string"
        ? { ...r, doc: JSON.parse(r.doc) as PaperDocJson }
        : (r as PendingRecord),
    )
  },
  async save(record) {
    const stored: StoredRecord = { ...record, doc: serialized(record.doc) }
    await request((await store("readwrite")).put(stored))
  },
  async remove(paperId, clientId) {
    await request((await store("readwrite")).delete([paperId, clientId]))
  },
}

export function memoryStore(): PendingStore & { records: Map<string, PendingRecord> } {
  const records = new Map<string, PendingRecord>()
  const key = (paperId: string, clientId: string) => `${paperId}:${clientId}`
  return {
    records,
    async list(paperId) {
      return [...records.values()].filter((r) => r.paperId === paperId)
    },
    async save(record) {
      records.set(key(record.paperId, record.clientId), record)
    },
    async remove(paperId, clientId) {
      records.delete(key(paperId, clientId))
    },
  }
}

/** Drops every unsent step on this device, for Delete account: the Papers they edit are gone. */
export async function clearPending(): Promise<void> {
  await request((await store("readwrite")).clear())
}
