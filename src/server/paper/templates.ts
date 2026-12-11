import { Hono } from "hono"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import { DEFAULT_DESIGN, TEMPLATES, type TemplateId } from "../../domain/paper/templates.ts"
import type { ApiDeps } from "../registry/http.ts"
import { renderPageHtml } from "./thumbnail.ts"

const text = (t: string) => [{ type: "text", text: t }]
let n = 0
const node = (type: string, content?: PaperDocJson[] | string, attrs: object = {}) => ({
  type,
  attrs: { id: `sample-${n++}`, ...attrs },
  ...(content === undefined
    ? {}
    : { content: typeof content === "string" ? text(content) : content }),
})
const bullets = (items: string[]) =>
  node(
    "list",
    items.map((item) => node("listItem", [node("paragraph", item)])),
  )
const entry = (title: string, date: string, items: string[] = []) =>
  node("entry", [
    node("entryTitle", title),
    node("entryDate", date),
    ...(items.length ? [bullets(items)] : []),
  ])
const section = (kind: string, title: string, body: PaperDocJson[]) =>
  node("section", [node("sectionTitle", title), ...body], { kind })

/** The one sample the Templates page shows in every template. Made-up facts only. */
function sample(template: TemplateId): PaperDocJson {
  return {
    type: "doc",
    attrs: { design: { ...DEFAULT_DESIGN, template } },
    content: [
      node("header", [
        node("name", "Linh Nguyen"),
        node("contact", "Product intern  |  Ho Chi Minh City  |  linh.nguyen@example.com"),
      ]),
      section("experience", "Experience", [
        entry("Marketing intern, Lumière", "Jun 2025 to now", [
          "Grew Instagram followers by 38% in four months across 12 campaigns.",
          "Wrote weekly TikTok scripts; 3 of them passed 100k views.",
        ]),
      ]),
      section("projects", "Projects", [
        entry("Campus room booking app, product lead", "Sep 2024 to Jan 2025", [
          "Interviewed 40 students and wrote the first spec with two engineers.",
          "Launched to 1,200 users; booking a room now takes 30 seconds, not 5 minutes.",
        ]),
      ]),
      section("education", "Education", [
        entry("National Economics University, BBA in Business Analytics", "2022 to 2026", [
          "GPA 3.6 / 4. Courses: product management, data analytics, UX research.",
        ]),
      ]),
      section("skills", "Skills", [node("paragraph", "Figma, SQL, Google Analytics, Notion")]),
    ],
  } as PaperDocJson
}

export type TemplatePreview = { readonly id: TemplateId; readonly page: string }

/** Rendered once: the samples never change while the server runs. */
let rendered: TemplatePreview[] | null = null

export function templatePreviews(): TemplatePreview[] {
  rendered ??= TEMPLATES.map((id) => ({
    id,
    page: renderPageHtml("cv", sample(id), { pageOne: true }),
  }))
  return rendered
}

export function templateRoutes(deps: ApiDeps): Hono {
  const api = new Hono()
  api.get("/templates", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    return c.json({ templates: templatePreviews() })
  })
  return api
}
