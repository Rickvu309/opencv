# Rules

1. Two write paths, and nothing else writes user data. Rows change only through the command dispatcher. Paper document text changes only through the Paper step log.
2. Receipts are computed, never declared. A command's pure function returns the new rows, and the dispatcher stores the diff as the receipt.
3. Declare each list once. Stages, close reasons, commands, plans, block types, public pages and app URL prefixes each have one list in code, and everything else is generated from it.
4. Every automatic write is safe to repeat. Ids derive from what caused the write, so running it twice changes nothing the second time.

## Imports

- `domain/` imports nothing from `server/`, `web/` or `site/`.
- `site/` imports nothing from `web/`. It may import `domain/apply` and `domain/coach`.
- No file imports past a module's public entry.
