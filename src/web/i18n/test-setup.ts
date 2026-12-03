import { i18n } from "@lingui/core"

// Tests read the English source text, which the macros keep outside production builds.
i18n.loadAndActivate({ locale: "en", messages: {} })
