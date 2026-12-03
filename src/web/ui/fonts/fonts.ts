import type { FontId } from "../../../domain/paper/templates.ts"

export type FontFace = {
  /** What the Font menu says. Proprietary names show their open lookalike. */
  readonly label: string
  /** The CSS family that faces.css defines. */
  readonly family: string
  /** The file name prefix of the face in faces/. Inter lives beside the app's own copy. */
  readonly files: string
}

const face = (label: string, family = label): FontFace => ({
  label,
  family,
  files: family.toLowerCase().replaceAll(" ", "-"),
})

export const FONT_FACES: Readonly<Record<FontId, FontFace>> = {
  inter: { label: "Inter", family: "Inter Sheet", files: "inter" },
  "amatic-sc": face("Amatic SC"),
  anton: face("Impact", "Anton"),
  carlito: face("Calibri", "Carlito"),
  comfortaa: face("Comfortaa"),
  cousine: face("Courier New", "Cousine"),
  "eb-garamond": face("EB Garamond"),
  gelasio: face("Georgia", "Gelasio"),
  inconsolata: face("Consolas", "Inconsolata"),
  lexend: face("Lexend"),
  lobster: face("Lobster"),
  lora: face("Lora"),
  merriweather: face("Merriweather"),
  montserrat: face("Montserrat"),
  "noto-sans": face("Tahoma", "Noto Sans"),
  nunito: face("Nunito"),
  "patrick-hand": face("Patrick Hand"),
  "playpen-sans": face("Comic Sans MS", "Playpen Sans"),
  tinos: face("Times New Roman", "Tinos"),
}

/** The menu's order: alphabetical by what it says. */
export const FONT_MENU: readonly FontId[] = (Object.keys(FONT_FACES) as FontId[]).sort((a, b) =>
  FONT_FACES[a].label.localeCompare(FONT_FACES[b].label),
)
