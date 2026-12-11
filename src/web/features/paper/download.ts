import { t } from "@lingui/core/macro"
import { personFetch } from "../../lib/session.ts"
import { toast } from "../../ui/toast.tsx"

export type PaperFile = "pdf" | "docx"

/** Saves the server's PDF or Word file of a Paper and says so (W4.17). */
export async function downloadPaper(
  personId: string,
  paperId: string,
  title: string,
  file: PaperFile,
): Promise<void> {
  const name = `${title.trim() || "Paper"}.${file}`
  try {
    const res = await personFetch(personId, `/api/paper/${paperId}/${file}`)
    if (!res.ok) throw new Error(String(res.status))
    const url = URL.createObjectURL(await res.blob())
    const link = document.createElement("a")
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    toast(t`${name} downloaded`)
  } catch {
    toast(t`Couldn't download ${name}. Try again.`)
  }
}

/**
 * Hands the PDF to the system share sheet where the browser can share files. Resolves false
 * where it can't, so the caller saves the file instead. A cancelled share counts as shared.
 */
export async function sharePaper(
  personId: string,
  paperId: string,
  title: string,
): Promise<boolean> {
  const name = `${title.trim() || "Paper"}.pdf`
  const res = await personFetch(personId, `/api/paper/${paperId}/pdf`)
  if (!res.ok) return false
  const file = new File([await res.blob()], name, { type: "application/pdf" })
  if (!navigator.canShare?.({ files: [file] })) return false
  try {
    await navigator.share({ files: [file], title: name })
  } catch (error) {
    if ((error as Error).name !== "AbortError") return false
  }
  return true
}

/** Print opens the server PDF, not the browser's print of the app. */
export function printPaper(paperId: string): void {
  window.open(`/api/paper/${paperId}/pdf?inline=1`, "_blank", "noopener")
}
