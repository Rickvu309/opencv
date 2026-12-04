/** Every tab reads "<page> · opencv", so one place sets the order and the separator (WCAG 2.4.2). */
export const pageTitle = (page: string) => `${page} · opencv`

/** A route's `head`, for the pages whose title is fixed. */
export const titled = (page: () => string) => () => ({ meta: [{ title: pageTitle(page()) }] })
