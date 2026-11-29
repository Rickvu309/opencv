/**
 * The thin shell. Three generic routes serve the whole registry; no per-command route exists.
 *   POST /api/commands/:name   record | stream | intrinsic
 *   POST /api/reads/:name      query
 *   GET  /api/coach/runs/:id/events   SSE from run_events (Last-Event-ID = seq)
 *   GET  /api/paper/:id/steps?since=v SSE of StepBatch (the plan's "step stream" has no endpoint: D-20)
 * Board reads are two calls in the SHELL, never one write-on-read: dispatch(job.sweepQuiet) then run(board.read).
 */
import { Hono } from "hono";
import { CommandId } from "../core/ids";
import { REGISTRY, isCommandName, type Dispatcher } from "../registry";
import { statusOf } from "./dispatch";

export interface ApiDeps { readonly dispatcherFor: (req: Request) => Promise<Dispatcher | null> }

export function mountApi(app: Hono, deps: ApiDeps): void {
  app.post("/api/commands/:name", async (c) => {
    const name = c.req.param("name");
    if (!isCommandName(name)) return c.json({ code: "not_found" }, 404);
    const def = REGISTRY[name];
    if (def.kind === "query") return c.json({ code: "not_found" }, 404); // one way: reads use /api/reads
    const d = await deps.dispatcherFor(c.req.raw);
    if (!d) return c.json({ code: "forbidden", message: "Sign in again." }, 401);
    const body = (await c.req.json()) as { commandId?: unknown; input?: unknown };
    const commandId = CommandId.safeParse(body.commandId);
    if (!commandId.success) return c.json({ code: "invalid", message: "commandId required" }, 400);
    // TODO: the typed call needs InputOf<typeof name>; the dispatcher re-parses `body.input` with def.input (step 1), so pass unknown through an `unsafeRun` that is private to server/.
    return c.json({ code: "not_implemented", status: statusOf({ code: "invalid", message: "" }) }, 501);
  });
}
