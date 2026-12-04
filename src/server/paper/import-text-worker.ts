import { parentPort, workerData } from "node:worker_threads"
import mammoth from "mammoth"
import { extractText, getDocumentProxy } from "unpdf"
import { htmlLines } from "./import-text.ts"

const { kind, bytes } = workerData as { kind: "pdf" | "docx"; bytes: Uint8Array }

if (kind === "pdf") {
  const pdf = await getDocumentProxy(bytes, { verbosity: 0 })
  const { text } = await extractText(pdf, { mergePages: false })
  parentPort?.postMessage(text.flatMap((page) => page.split("\n")))
} else {
  const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) })
  parentPort?.postMessage(htmlLines(value))
}
