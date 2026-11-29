import type { Node } from "prosemirror-model";
import type { PaperId, UserId } from "../../domain/ids.ts";
import type { FitVerdict } from "../../domain/paper/index.ts";

/**
 * Server fit verdict and PDF. The print page is NOT an SPA route that a headless browser must log
 * into. The worker builds the HTML itself:
 *
 *   html = printDocument(project(doc, "kept"))   // DOMSerializer of the one schema + template CSS inlined
 *   page.setContent(html); await document.fonts.ready; measure; page.pdf({ preferCSSPageSize, tagged })
 *
 * Fonts load from a local file route inside the Chromium context. No session, no network, no
 * auth token for the print route, and the editor and print share the schema's toDOM.
 */
export function printDocument(keptDoc: Node, options: { readonly forPdf: boolean }): string {
  void keptDoc;
  void options;
  throw new Error("not implemented");
}

/**
 * Coalescing: one pending verdict per paper (pg-boss singletonKey = paperId). A newer version
 * replaces the queued one; a finished verdict for an older version is stored but does not reach
 * the editor if a newer one is pending. Debounce 1.5 s after the last append.
 */
export async function requestVerdict(userId: UserId, paperId: PaperId, version: number): Promise<void> {
  void userId;
  void paperId;
  void version;
  throw new Error("not implemented");
}

/**
 * For check_fit and Download: the verdict for exactly `version`, waiting up to `timeoutMs` on the
 * verdict pulse. `pending` is a valid answer the Coach must handle ("I'll check the fit when it's ready").
 */
export async function awaitVerdict(paperId: PaperId, version: number, timeoutMs: number): Promise<FitVerdict | { readonly status: "pending" }> {
  void paperId;
  void version;
  void timeoutMs;
  throw new Error("not implemented");
}
