import { t } from "@lingui/core/macro"
import { Mail, Monitor } from "lucide-react"
import { useMemo } from "react"
import type { PrefsPatch } from "../../../domain/commands/prefs-set.ts"
import type { UserId } from "../../../domain/ids.ts"
import { START_PAGES } from "../../../domain/routes.ts"
import type { Zone } from "../../../domain/time.ts"
import { START_PAGE_LABELS, SETTINGS } from "../../i18n/settings.ts"
import { useRefetchAll } from "../../lib/person-query.ts"
import { useCommand } from "../../lib/use-command.ts"
import { Select } from "../../ui/select.tsx"
import { Switch } from "../../ui/switch.tsx"
import { toast } from "../../ui/toast.tsx"
import { ACCOUNT, type Account, Group, Row, SettingsPage, useAccount } from "./page.tsx"
import { type LanguageChoice, chooseLanguage, languageChoice } from "../../i18n/locale.ts"

const COPY = SETTINGS.preferences

/** "Ho Chi Minh City (UTC+7)" for `Asia/Ho_Chi_Minh`. */
export function zoneLabel(zone: string, at = new Date()): string {
  const city = zone.split("/").at(-1)?.replaceAll("_", " ") ?? zone
  const offset =
    new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT"
  const utc = offset === "GMT" ? "UTC" : offset.replace("GMT", "UTC")
  return `${city === "Ho Chi Minh" ? "Ho Chi Minh City" : city} (${utc})`
}

function useZoneOptions(current: string) {
  return useMemo(() => {
    const zones = Intl.supportedValuesOf("timeZone")
    const all = zones.includes(current) ? zones : [current, ...zones]
    return all.map((zone) => ({ value: zone, label: zoneLabel(zone) }))
  }, [current])
}

/** W6.1. Each change is one `prefs.set`, shown at once and rolled back if it fails. */
export function Preferences({ userId }: { userId: UserId }) {
  const account = useAccount(userId)
  const refetchAll = useRefetchAll()
  const prefs = useCommand("prefs.set", {
    userId,
    optimistic: {
      key: ACCOUNT,
      slice: (data: Account) =>
        new Map([
          [
            "prefs",
            { ...data.prefs, id: "prefs", deletedAt: null, timeZone: data.prefs.timeZone as Zone },
          ],
        ]),
      merge: (data: Account, next) => {
        const row = next.get("prefs")
        if (!row) return data
        const { id: _, deletedAt: __, ...rest } = row
        return { ...data, prefs: rest }
      },
    },
  })
  const zones = useZoneOptions(account.data?.prefs.timeZone ?? "Asia/Ho_Chi_Minh")

  const change = (patch: PrefsPatch) =>
    prefs.send(patch).then(
      // Board stamps, deadlines and the start page all read the zone, so everything is read again.
      () => (patch.timeZone ? refetchAll() : undefined),
      () => void toast(SETTINGS.saveFailed),
    )

  const data = account.data
  return (
    <SettingsPage title={t`Preferences`}>
      {data && (
        <>
          <Group label={COPY.interface}>
            <Row title={COPY.language} hint={COPY.languageHint}>
              <Select
                aria-label={COPY.language}
                className="w-[240px]"
                options={[
                  { value: "browser", label: COPY.browserLanguage },
                  // Each language is named in itself, so a person can find their own.
                  { value: "en", label: "English" },
                  { value: "vi", label: "Tiếng Việt" },
                ]}
                value={languageChoice()}
                onValueChange={(choice) => choice && chooseLanguage(choice as LanguageChoice)}
              />
            </Row>
            <Row title={COPY.timeZone} hint={COPY.timeZoneHint}>
              <Select
                aria-label={COPY.timeZone}
                className="w-[240px]"
                options={zones}
                value={data.prefs.timeZone}
                onValueChange={(zone) => zone && void change({ timeZone: zone as Zone })}
              />
            </Row>
            <Row title={COPY.startPage} hint={COPY.startPageHint}>
              <Select
                aria-label={COPY.startPage}
                className="w-[240px]"
                options={START_PAGES.map((p) => ({ value: p, label: START_PAGE_LABELS[p] }))}
                value={data.prefs.startPage}
                onValueChange={(page) =>
                  page && void change({ startPage: page as (typeof START_PAGES)[number] })
                }
              />
            </Row>
          </Group>
          <Group label={COPY.notifications}>
            <Row
              icon={<Mail aria-hidden size={15} strokeWidth={1.5} />}
              title={COPY.email}
              hint={data.email}
            >
              <Toggle
                label={COPY.email}
                on={data.prefs.notifyEmail}
                onChange={(on) => void change({ notifyEmail: on })}
              />
            </Row>
            <Row
              icon={<Monitor aria-hidden size={15} strokeWidth={1.5} />}
              title={COPY.browser}
              hint={COPY.browserHint}
            >
              <Toggle
                label={COPY.browser}
                on={data.prefs.notifyBrowser}
                onChange={(on) => void change({ notifyBrowser: on })}
              />
            </Row>
          </Group>
        </>
      )}
    </SettingsPage>
  )
}

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string
  on: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <label className="flex items-center gap-2.5 text-13 text-ink-secondary">
      {on ? COPY.enabled : COPY.off}
      <Switch aria-label={label} checked={on} onCheckedChange={onChange} />
    </label>
  )
}
