import { randomUUID } from "node:crypto"
import type { APIRequestContext, Page } from "@playwright/test"
import { Node } from "prosemirror-model"
import { Transform } from "prosemirror-transform"
import { cvSchema } from "../../src/domain/paper/schema.ts"
import { logIn } from "./login.ts"

/** A set-up person with one new CV, open in the editor. Returns the Paper's id. */
export async function openNewCv(page: Page, baseURL: string): Promise<string> {
  const api = page.request
  const headers = { origin: baseURL }
  await logIn(api, `editor-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })
  const res = await api.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv" } },
  })
  const { paperId } = ((await res.json()) as { result: { paperId: string } }).result
  await page.goto(`/cvs/${paperId}/edit`)
  await page.locator(".paper-editable").waitFor()
  return paperId
}

export type StoredPaper = { doc: unknown; docVersion: number; title: string }

export async function storedPaper(api: APIRequestContext, id: string): Promise<StoredPaper> {
  return (await (await api.get(`/api/paper/${id}`)).json()) as StoredPaper
}

/** The text of every block the server holds, one per line. */
export async function storedText(api: APIRequestContext, id: string): Promise<string> {
  const doc = Node.fromJSON(cvSchema, (await storedPaper(api, id)).doc)
  const lines: string[] = []
  doc.descendants((node) => {
    if (node.isTextblock) lines.push(node.textContent)
    return !node.isTextblock
  })
  return lines.join("\n")
}

/** Replaces the Paper's text through the step log, as a tab would. */
export async function writeDoc(
  api: APIRequestContext,
  baseURL: string,
  id: string,
  build: (doc: Node) => Node,
): Promise<void> {
  const stored = await storedPaper(api, id)
  const doc = Node.fromJSON(cvSchema, stored.doc)
  const next = build(doc)
  const tr = new Transform(doc).replaceWith(0, doc.content.size, next.content)
  const res = await api.post(`/api/paper/${id}/steps`, {
    headers: { origin: baseURL },
    data: {
      version: stored.docVersion,
      clientId: `seed-${randomUUID()}`,
      steps: tr.steps.map((step, seq) => ({ seq, step: step.toJSON() })),
    },
  })
  if (!res.ok()) throw new Error(`seed steps ${res.status()} ${await res.text()}`)
}

/** A CV whose Experience runs `bullets` bullets long. */
export function longCv(doc: Node, bullets: number): Node {
  let n = 0
  const id = () => `seed-${n++}`
  const text = (t: string) => [{ type: "text", text: t }]
  const items = Array.from({ length: bullets }, (_, i) => ({
    type: "listItem",
    attrs: { id: id() },
    content: [
      {
        type: "paragraph",
        attrs: { id: id() },
        content: text(`Ran ${i + 1} social campaigns and grew followers by 38% in four months.`),
      },
    ],
  }))
  return Node.fromJSON(cvSchema, {
    type: "doc",
    attrs: doc.attrs,
    content: [
      doc.child(0).toJSON(),
      {
        type: "section",
        attrs: { id: id(), kind: "experience" },
        content: [
          { type: "sectionTitle", attrs: { id: id() }, content: text("Experience") },
          { type: "list", attrs: { id: id() }, content: items },
        ],
      },
    ],
  })
}

/** Puts the caret `offset` characters into the first text of `selector`, through the DOM. */
export async function caretIn(page: Page, selector: string, offset: number | "end", length = 0) {
  await page.evaluate(
    ({ selector, offset, length }) => {
      const el = document.querySelector(selector)!
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const text = walker.nextNode() as Text | null
      const selection = window.getSelection()!
      ;(document.querySelector(".paper-editable") as HTMLElement).focus()
      if (!text) {
        selection.collapse(el, 0)
        return
      }
      const at = offset === "end" ? text.length : offset
      selection.setBaseAndExtent(text, at, text, at + length)
    },
    { selector, offset, length },
  )
  await page.waitForTimeout(50)
}
