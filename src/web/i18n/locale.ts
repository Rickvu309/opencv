import { type Messages, i18n } from "@lingui/core"

export const LOCALES = ["en", "vi"] as const
export type Locale = (typeof LOCALES)[number]
/** W6.1's Language setting. `browser` follows the browser's own language list. */
export type LanguageChoice = Locale | "browser"

const KEY = "opencv.language"

const CATALOGS: Record<Locale, () => Promise<{ messages: Messages }>> = {
  en: () => import("./locales/en/messages.po"),
  vi: () => import("./locales/vi/messages.po"),
}

export function languageChoice(): LanguageChoice {
  try {
    const stored = localStorage.getItem(KEY)
    return stored === "en" || stored === "vi" ? stored : "browser"
  } catch {
    return "browser"
  }
}

/** The first of the browser's languages that opencv speaks, else English. */
export function browserLocale(languages: readonly string[] = navigator.languages): Locale {
  for (const tag of languages) {
    const base = tag.toLowerCase().split("-")[0]
    if (base === "vi" || base === "en") return base
  }
  return "en"
}

export function resolveLocale(choice: LanguageChoice = languageChoice()): Locale {
  return choice === "browser" ? browserLocale() : choice
}

/** Loads one catalog and makes it the active one, before any screen renders. */
export async function activateLocale(locale: Locale): Promise<void> {
  const { messages } = await CATALOGS[locale]()
  i18n.loadAndActivate({ locale, messages })
  document.documentElement.lang = locale
}

/** Copy is read once at load, so a new language takes effect with a reload. */
export function chooseLanguage(choice: LanguageChoice): void {
  try {
    if (choice === "browser") localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {}
  location.reload()
}
