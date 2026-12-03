import { describe, expect, it } from "vitest"
import { z } from "zod"
import type { AnyCommand } from "../../domain/change/index.ts"
import { MAX_STRICT_TOOLS, buildCatalog, paperText, strictSchema, toolName } from "./tools.ts"

const exposed = (name: string, input: z.ZodType = z.strictObject({ id: z.string() })) =>
  ({
    name,
    input,
    coach: { tool: "derive", describe: name, policy: () => "auto" },
  }) as unknown as AnyCommand

describe("the Coach tool catalog", () => {
  it("turns on only read tools, none strict, and no delete or Keep tool", () => {
    const catalog = buildCatalog()
    expect([...catalog.keys()].sort()).toEqual([
      "ask_question",
      "capture_job_post",
      "offer_follow_ups",
      "read_board",
      "read_job",
      "read_paper",
    ])
    expect([...catalog.values()].filter((t) => t.definition.strict)).toEqual([])
  })

  it("names a command's tool with underscores and makes it strict", () => {
    const tool = buildCatalog([exposed("job.move")]).get(toolName("job.move"))
    expect(tool?.definition).toMatchObject({ name: "job_move", strict: true })
  })

  it("fails the boot past 15 strict tools", () => {
    const many = Array.from({ length: MAX_STRICT_TOOLS + 1 }, (_, i) => exposed(`cmd.n${i}`))
    expect(() => buildCatalog(many.slice(0, MAX_STRICT_TOOLS))).not.toThrow()
    expect(() => buildCatalog(many)).toThrow(/16 strict tools/)
  })

  it("rewrites oneOf to anyOf and strips limits zod checks on arrival", () => {
    const schema = z.strictObject({
      entry: z.discriminatedUnion("to", [
        z.strictObject({ to: z.literal("applied"), on: z.string().min(10).max(10) }),
        z.strictObject({ to: z.literal("closed"), reason: z.string() }),
      ]),
      count: z.number().int().min(1).max(5),
    })
    const json = JSON.stringify(strictSchema("job_move", schema))
    expect(json).toContain('"anyOf"')
    expect(json).not.toMatch(/oneOf|minLength|maxLength|"minimum"|"maximum"|\$schema/)
  })

  it("refuses an object that allows extra keys and a recursive schema", () => {
    expect(() => strictSchema("loose", z.object({ id: z.string() }))).toThrow(/extra keys/)
    const Node: z.ZodType = z.lazy(() => z.strictObject({ children: z.array(Node) }))
    expect(() => strictSchema("tree", z.strictObject({ root: Node }))).toThrow(/recursive/)
  })

  it("reads a CV as text with its roles and bullets", () => {
    const text = (t: string) => ({ type: "text", text: t })
    const doc = {
      type: "doc",
      content: [
        { type: "section", content: [{ type: "paragraph", content: [text("EXPERIENCE")] }] },
        {
          type: "entry",
          content: [
            { type: "paragraph", content: [text("Marketing intern, Kite Studio")] },
            {
              type: "list",
              content: [
                { type: "paragraph", content: [text("Grew TikTok to 12k followers")] },
                { type: "paragraph", content: [text("Wrote 30 posts")] },
              ],
            },
          ],
        },
      ],
    }
    expect(paperText(doc)).toEqual({
      text: "EXPERIENCE\nMarketing intern, Kite Studio\n• Grew TikTok to 12k followers\n• Wrote 30 posts",
      roles: 1,
      bullets: 2,
    })
  })
})
