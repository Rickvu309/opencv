# G2a. Drag library status

**Result: pass.** Checked by the root on 2026-11-29. No spike code was needed, so there is no spike branch or SHA.

## Pass predicate

`@atlaskit/pragmatic-drag-and-drop` is not deprecated and had a release in the last 6 months.

## Evidence

- **npm.** `npm view @atlaskit/pragmatic-drag-and-drop deprecated version dist-tags` printed no `deprecated` field, `latest` 4.0.0. The registry's `time` map shows 4.0.0 on 2026-09-24, 3.1.0 on 2026-08-29 and 3.0.0 on 2026-08-14. The last release is 66 days old.
- **GitHub.** `gh api repos/atlassian/pragmatic-drag-and-drop` returned `archived: false` and `pushed_at: 2026-11-28T02:45:39Z`.
- **atlassian.design.** The about page's sidebar carries `deprecated` and `intent-to-deprecate` labels. Every one names another component: Atlassian navigation, Blanket, Layout grid, Onboarding (spotlight), Page layout, Portal and Side navigation are `deprecated`, and Drawer, Focus ring, Inline dialog, Menu, Page, Table and XCSS are `intent-to-deprecate`. None names Pragmatic drag and drop. That explains the "Deprecated" label `01-tech-stack.md` saw near the Pragmatic link.

## For comparison

`@dnd-kit/react` is at 0.5.3 with a `beta` tag of `0.5.3-beta-20261031140713`.
