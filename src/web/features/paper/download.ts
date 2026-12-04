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

/** Print opens the server PDF, not the browser's print of the app. */
export function printPaper(paperId: string): void {
  window.open(`/api/paper/${paperId}/pdf?inline=1`, "_blank", "noopener")
}
