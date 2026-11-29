const UNICODE_SPACES = /[   -   　]/g
const COMBINING_MARKS = /\p{M}/gu

export function isNfc(text: string): boolean {
  return text === text.normalize("NFC")
}

export function toNfc(text: string): string {
  return text.normalize("NFC")
}

/** The search key for Vietnamese text: no marks, đ as d, lowercase, plain spaces. */
export function foldForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .replace(/[đĐ]/g, "d")
    .replace(UNICODE_SPACES, " ")
    .toLowerCase()
}
