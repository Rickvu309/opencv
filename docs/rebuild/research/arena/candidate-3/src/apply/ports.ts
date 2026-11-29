import type { Ctx, SpendPort } from "../kernel/ctx"
import type { PaperPort } from "../kernel/ports"

export type { PaperPort }

export interface PageFetcher {
  /** Guarded: private IPs blocked, 8 s, 512 KB, 4 redirects. Returns null on any refusal. */
  fetch(url: string): Promise<{ readonly finalUrl: string; readonly html: string } | null>
}
export interface PostExtractor {
  /** Model call with per-field quoted evidence; reports its own spend through SpendPort. */
  extract(ctx: Ctx, text: string): Promise<{ readonly role: string | null; readonly company: string | null; readonly deadline: string | null; readonly evidence: Readonly<Record<string, string>> }>
}

export interface ApplyDeps {
  readonly papers: PaperPort
  readonly pages: PageFetcher
  readonly extractor: PostExtractor
  readonly spend: SpendPort
}
