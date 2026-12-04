import { createHash, createHmac } from "node:crypto"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Worker } from "node:worker_threads"
import { and, eq, inArray } from "drizzle-orm"
import type { UserId } from "../../domain/ids.ts"
import type { Db } from "../db/client.ts"
import { files } from "../db/schema/coach.ts"

export const MAX_FILE_BYTES = 10 * 1024 * 1024

const TYPES = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/webp": "WEBP",
  "text/plain": "TXT",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
} as const
export type MediaType = keyof typeof TYPES

export const isMediaType = (type: string): type is MediaType => type in TYPES

/** The bytes of attached files. R2 in deployed environments, a local folder otherwise. */
export interface FileStore {
  readonly kind: "r2" | "disk"
  put(key: string, bytes: Uint8Array, mediaType: string): Promise<void>
  get(key: string): Promise<Uint8Array>
  /** Removes one object. A missing key is not an error, so deleting twice is safe. */
  delete(key: string): Promise<void>
}

export function diskStore(root: string): FileStore {
  return {
    kind: "disk",
    async put(key, bytes) {
      const path = join(root, key)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, bytes)
    },
    get: async (key) => new Uint8Array(await readFile(join(root, key))),
    delete: (key) => rm(join(root, key), { force: true }),
  }
}

export type R2Config = {
  readonly accountId: string
  readonly accessKeyId: string
  readonly secretAccessKey: string
  readonly bucket: string
}

/** R2 through its S3 API, signed with AWS Signature Version 4 (region `auto`). */
export function r2Store(config: R2Config): FileStore {
  const host = `${config.accountId}.r2.cloudflarestorage.com`
  const send = async (
    method: "PUT" | "GET" | "DELETE",
    key: string,
    body?: Uint8Array,
    type?: string,
  ) => {
    const path = `/${config.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`
    const amzDate = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "")
    const day = amzDate.slice(0, 8)
    const payloadHash = sha256(body ?? new Uint8Array())
    const headers: Record<string, string> = {
      host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      ...(type ? { "content-type": type } : {}),
    }
    const names = Object.keys(headers).sort()
    const canonical = [
      method,
      path,
      "",
      ...names.map((n) => `${n}:${headers[n]}`),
      "",
      names.join(";"),
      payloadHash,
    ].join("\n")
    const scope = `${day}/auto/s3/aws4_request`
    const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n")
    let key2: Buffer = hmac(`AWS4${config.secretAccessKey}`, day)
    for (const part of ["auto", "s3", "aws4_request"]) key2 = hmac(key2, part)
    const signature = createHmac("sha256", key2).update(toSign).digest("hex")
    const { host: _, ...sent } = headers
    const res = await fetch(`https://${host}${path}`, {
      method,
      body: body ? Buffer.from(body) : undefined,
      headers: {
        ...sent,
        authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`,
      },
    })
    if (!res.ok) throw new Error(`R2 ${method} failed: ${res.status}`)
    return res
  }
  return {
    kind: "r2",
    async put(key, bytes, mediaType) {
      await send("PUT", key, bytes, mediaType)
    },
    get: async (key) => new Uint8Array(await (await send("GET", key)).arrayBuffer()),
    async delete(key) {
      await send("DELETE", key)
    },
  }
}

function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex")
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest()
}

const PDF_WORKER = new URL("./pdf-pages-worker.ts", import.meta.url)
const PARSE_TIMEOUT_MS = 5_000
const PARSE_WORKERS = 2
let parsing = 0
const parseQueue: (() => void)[] = []

/**
 * Runs one parse of an uploaded file in a worker thread, so a crafted file can't block the
 * event loop. At most two run at once and the rest queue. A file over the size limit, a parse
 * error, a parse over the time limit or a worker over its heap limit all read as null.
 */
export async function parseInWorker<T>(
  worker: URL,
  data: unknown,
  bytes: Uint8Array,
  accept: (message: unknown) => T | null,
  timeoutMs = PARSE_TIMEOUT_MS,
): Promise<T | null> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_FILE_BYTES) return null
  if (parsing >= PARSE_WORKERS) await new Promise<void>((resolve) => parseQueue.push(resolve))
  parsing++
  try {
    return await runWorker(worker, data, accept, timeoutMs)
  } finally {
    parsing--
    parseQueue.shift()?.()
  }
}

/** Pages in a PDF, read by `unpdf` in a worker thread. */
export function pdfPages(
  bytes: Uint8Array,
  options: { readonly timeoutMs?: number } = {},
): Promise<number | null> {
  return parseInWorker(
    PDF_WORKER,
    bytes,
    bytes,
    (n) => (typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null),
    options.timeoutMs,
  )
}

function runWorker<T>(
  url: URL,
  data: unknown,
  accept: (message: unknown) => T | null,
  timeoutMs: number,
): Promise<T | null> {
  return new Promise((resolve) => {
    const worker = new Worker(url, {
      workerData: data,
      resourceLimits: { maxOldGenerationSizeMb: 256 },
      stdout: true,
      stderr: true,
    })
    const finish = (value: T | null) => {
      clearTimeout(timer)
      worker.removeAllListeners()
      // A worker that dies after we stop listening (out of heap mid-terminate) must not crash the replica.
      worker.on("error", () => {})
      void worker.terminate()
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    worker.once("message", (message: unknown) => finish(accept(message)))
    // An uncaught error can arrive before a result the worker already posted. Node emits "exit"
    // only after delivering posted messages, so the error waits for "exit" to settle.
    worker.on("error", () => {})
    worker.once("exit", () => finish(null))
  })
}

export type FileChip = {
  readonly id: string
  readonly name: string
  readonly mediaType: string
  readonly size: number
  readonly pages: number | null
}

export async function saveFile(
  db: Db,
  store: FileStore,
  userId: UserId,
  file: { readonly name: string; readonly mediaType: MediaType; readonly bytes: Uint8Array },
): Promise<FileChip> {
  const id = crypto.randomUUID()
  const storageKey = `coach/${userId}/${id}`
  await store.put(storageKey, file.bytes, file.mediaType)
  const pages = file.mediaType === "application/pdf" ? await pdfPages(file.bytes) : null
  const chip: FileChip = {
    id,
    name: file.name.normalize("NFC").slice(0, 200),
    mediaType: file.mediaType,
    size: file.bytes.byteLength,
    pages,
  }
  await db.insert(files).values({ ...chip, userId, storageKey })
  return chip
}

export async function fileChips(
  db: Db,
  userId: UserId,
  ids: readonly string[],
): Promise<FileChip[]> {
  if (ids.length === 0) return []
  const rows = await db
    .select({
      id: files.id,
      name: files.name,
      mediaType: files.mediaType,
      size: files.size,
      pages: files.pages,
    })
    .from(files)
    .where(and(eq(files.userId, userId), inArray(files.id, [...ids])))
  return ids.flatMap((id) => rows.find((row) => row.id === id) ?? [])
}

/**
 * Swaps each `file_ref` block for the file itself, as an untrusted document or image block.
 * Bytes stay out of the stored transcript and are loaded for each model call.
 */
export async function expandFiles(
  db: Db,
  store: FileStore,
  userId: UserId,
  content: readonly unknown[],
): Promise<unknown[]> {
  const refs = content.flatMap((block) => (isFileRef(block) ? [block.fileId] : []))
  if (refs.length === 0) return [...content]
  const rows = await db
    .select()
    .from(files)
    .where(and(eq(files.userId, userId), inArray(files.id, refs)))
  const out: unknown[] = []
  for (const block of content) {
    if (!isFileRef(block)) {
      out.push(block)
      continue
    }
    const row = rows.find((r) => r.id === block.fileId)
    if (!row) continue
    const data = Buffer.from(await store.get(row.storageKey)).toString("base64")
    if (row.mediaType === "application/pdf") {
      out.push({
        type: "document",
        title: row.name,
        source: { type: "base64", media_type: "application/pdf", data },
      })
    } else if (row.mediaType.startsWith("image/")) {
      out.push({ type: "image", source: { type: "base64", media_type: row.mediaType, data } })
    } else if (row.mediaType === "text/plain") {
      out.push({
        type: "document",
        title: row.name,
        source: {
          type: "text",
          media_type: "text/plain",
          data: Buffer.from(data, "base64").toString("utf8"),
        },
      })
    } else {
      out.push({
        type: "text",
        text: `(Attached "${row.name}", a Word file the Coach cannot read yet.)`,
      })
    }
  }
  return out
}

function isFileRef(block: unknown): block is { type: "file_ref"; fileId: string } {
  return (
    typeof block === "object" && block !== null && (block as { type?: unknown }).type === "file_ref"
  )
}
