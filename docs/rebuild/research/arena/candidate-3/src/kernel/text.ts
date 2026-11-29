/** Text rules every context shares. Pure; imported by web and server. */
export function nfc(s: string): string {
  throw new Error("not implemented")
}
/** NFD, strip U+0300..U+036F, d-bar to d, NBSP to space, lower-case. Used for search keys and `expect` compares. */
export function foldForSearch(s: string): string {
  throw new Error("not implemented")
}
/**
 * Comparison used wherever the Coach quotes the document back (`expect`).
 * Both sides pass through NFC and NBSP folding, so Unikey's decomposed output still matches.
 */
export function sameText(a: string, b: string): boolean {
  throw new Error("not implemented")
}
