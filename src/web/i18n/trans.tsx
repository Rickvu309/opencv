import { i18n } from "@lingui/core"
import { TransNoContext, type TransProps } from "@lingui/react/server"

/**
 * The `<Trans>` macro renders this. Copy is fixed for the life of the page, so it reads the
 * global catalog and needs no provider, in the app or in tests.
 */
export function Trans(props: TransProps) {
  return <TransNoContext {...props} lingui={{ i18n }} />
}
