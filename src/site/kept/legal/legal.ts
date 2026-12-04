export type LegalDoc = {
  title: string
  description: string
  /** ISO date the text takes effect. */
  effective: string
  sections: readonly { heading: string; paragraphs: readonly string[] }[]
}

export const CONTACT_EMAIL = "hi@opencv.me"
