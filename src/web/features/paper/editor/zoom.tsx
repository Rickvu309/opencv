import { t } from "@lingui/core/macro"
import { ChevronDown } from "lucide-react"
import { useState } from "react"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../../ui/menu.tsx"
import { toEditor } from "./tool-button.tsx"

export const ZOOMS = [50, 75, 90, 100, 125, 150, 200] as const
const ZOOM_KEY = "opencv.paperZoom"

function readZoom(): number {
  try {
    const value = Number(localStorage.getItem(ZOOM_KEY))
    return (ZOOMS as readonly number[]).includes(value) ? value : 100
  } catch {
    return 100
  }
}

/** The sheet's zoom, remembered per browser. It scales the sheet with CSS and changes no text. */
export function useZoom(): [number, (zoom: number) => void] {
  const [zoom, setZoom] = useState(readZoom)
  return [
    zoom,
    (next) => {
      setZoom(next)
      try {
        localStorage.setItem(ZOOM_KEY, String(next))
      } catch {
        // Zoom is a convenience; it resets to 100% without storage.
      }
    },
  ]
}

export function ZoomMenu({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  return (
    <Menu>
      <MenuTrigger
        aria-label={t`Zoom`}
        onMouseDown={(e) => e.preventDefault()}
        className="inline-flex h-8 w-[68px] shrink-0 items-center justify-between rounded-6 px-2 text-14 text-ink hover:bg-chip data-popup-open:bg-selected"
      >
        {zoom}%
        <ChevronDown size={14} aria-hidden className="text-ink-secondary" />
      </MenuTrigger>
      <MenuPopup finalFocus={toEditor} className="min-w-28">
        {ZOOMS.map((z) => (
          <MenuItem key={z} onClick={() => onZoom(z)} className={z === zoom ? "bg-chip" : ""}>
            {z}%
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  )
}
