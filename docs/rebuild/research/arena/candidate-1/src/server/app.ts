import type { Auth } from "better-auth";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { StartPage } from "../domain/routes.ts";
import { commandByName } from "../domain/registry.ts";
import { RunId, type UserId } from "../domain/ids.ts";
import type { EventSeq } from "../domain/coach/index.ts";
import { tailRun } from "./coach/run.ts";
import { type SessionPeek, type SiteDeps, mountSite } from "./site.ts";

type Env = { Variables: { userId: UserId } };

/**
 * Composition root. Order matters: health and API first, the public site and SPA fallback last
 * (mountSite registers the catch-all 404).
 */
export function buildApp(auth: Auth, site: Omit<SiteDeps, "peek">, startPageOf: (userId: string) => Promise<StartPage>): Hono<Env> {
  const app = new Hono<Env>();

  app.get("/health", (c) => c.text("ok"));

  const api = new Hono<Env>();
  api.use("*", async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ code: "unauthenticated" }, 401); // opens W6.6 over the screen
    c.set("userId", session.user.id as UserId);
    await next();
  });

  /** POST /api/commands/:name { commandId, input, expect? } -> dispatch with actor person. */
  api.post("/commands/:name", async (c) => {
    const command = commandByName(c.req.param("name"));
    if (!command) return c.json({ code: "not_found" }, 404);
    // TODO: parse CommandEnvelope; withUserTx(userId, "user_clock", tx => dispatch(tx, name, envelope, { kind: "person", userId }))
    //       map Refusal -> 400 invalid / 404 not_found / 409 out_of_date|changed_since / 422 idempotency_mismatch
    //       body for Apply: BoardAck projected from the receipt's touched job ids
    throw new Error("not implemented");
  });

  /** Coach run events, SSE id = seq, resumable with Last-Event-ID. */
  api.get("/coach/runs/:id/events", (c) => {
    const runId = RunId.parse(c.req.param("id"));
    const after = Number(c.req.header("Last-Event-ID") ?? 0) as EventSeq | 0;
    const userId = c.get("userId");
    return streamSSE(c, async (stream) => {
      const abort = new AbortController();
      stream.onAbort(() => abort.abort());
      for await (const event of tailRun(userId, runId, after, abort.signal)) {
        await stream.writeSSE({ id: String(event.seq), event: event.t, data: JSON.stringify(event) });
      }
    });
  });

  // Also: GET /api/board, GET|POST /api/paper/:id/steps, GET /api/pulse (SSE of Pulse),
  // POST /api/coach/chats/:id/messages, POST /api/coach/runs/:id/stop,
  // POST /api/coach/proposals/:id/{approve,deny}, POST /api/paper/:id/suggestions/resolve,
  // POST /api/coach/runs/:id/undo.
  app.route("/api", api);
  app.all("/api/*", (c) => c.json({ code: "not_found" }, 404));

  const peek: SessionPeek = async (headers) => {
    // Bounded: routing must not wait on a slow DB. 150 ms, then treat as signed out.
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 150));
    const session = await Promise.race([auth.api.getSession({ headers }).catch(() => null), timeout]);
    return session ? { startPage: await startPageOf(session.user.id) } : null;
  };
  mountSite(app, { ...site, peek });
  return app;
}
