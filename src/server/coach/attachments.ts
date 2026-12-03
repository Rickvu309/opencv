import { createHash, createHmac } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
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
  const send = async (method: "PUT" | "GET", key: string, body?: Uint8Array, type?: string) => {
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
  }
}

function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex")
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest()
}

/**
 * Pages in a PDF: the largest `/Count` of a `/Type /Pages` node, else the number of page
 * objects. A PDF that packs its page tree into compressed object streams reads as null.
 */
export function pdfPages(bytes: Uint8Array): number | null {
  const text = Buffer.from(bytes).toString("latin1")
  let count = 0
  for (const match of text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)) {
    count = Math.max(count, Number(match[1]))
  }
  for (const match of text.matchAll(/\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g)) {
    count = Math.max(count, Number(match[1]))
  }
  if (count > 0) return count
  const pages = text.match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0
  return pages > 0 ? pages : null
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
  const chip: FileChip = {
    id,
    name: file.name.normalize("NFC").slice(0, 200),
    mediaType: file.mediaType,
    size: file.bytes.byteLength,
    pages: file.mediaType === "application/pdf" ? pdfPages(file.bytes) : null,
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
