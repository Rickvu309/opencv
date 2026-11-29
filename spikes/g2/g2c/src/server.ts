import { createServer, type IncomingMessage, type Server } from "node:http"
import pg from "pg"
import { run, STAGES, type Ack, type Card, type MoveCommand, type Snapshot, type Stage } from "./domain.ts"

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS boards (user_id text PRIMARY KEY, version integer NOT NULL);
CREATE TABLE IF NOT EXISTS cards (
  user_id text NOT NULL REFERENCES boards(user_id),
  id text NOT NULL,
  stage text NOT NULL CHECK (stage IN ('not_now','maybe','applied','interview','offer','closed')),
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS receipts (
  user_id text NOT NULL REFERENCES boards(user_id),
  command_id text NOT NULL,
  actor text NOT NULL,
  version integer NOT NULL,
  PRIMARY KEY (user_id, command_id)
);`

export class InjectedFailure extends Error {}

async function readBoard(q: pg.PoolClient | pg.Pool, user: string, lock: boolean): Promise<Snapshot> {
  const b = await q.query<{ version: number }>(
    `SELECT version FROM boards WHERE user_id = $1 ${lock ? "FOR UPDATE" : ""}`,
    [user],
  )
  const c = await q.query<Card>("SELECT id, stage FROM cards WHERE user_id = $1 ORDER BY id", [user])
  return { version: b.rows[0].version, cards: c.rows }
}

export async function getBoard(pool: pg.Pool, user: string): Promise<Snapshot> {
  const client = await pool.connect()
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
    const snap = await readBoard(client, user, false)
    await client.query("COMMIT")
    return snap
  } finally {
    client.release()
  }
}

export async function applyCommand(
  pool: pg.Pool,
  user: string,
  actor: string,
  cmd: MoveCommand,
  injectFailure: boolean,
): Promise<Ack> {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const before = await readBoard(client, user, true)
    const after = run(before.cards, cmd)
    const touched = after.filter((c) => c.id === cmd.cardId)
    if (touched.length !== 1) throw new Error(`unknown card ${cmd.cardId}`)
    await client.query("UPDATE cards SET stage = $3 WHERE user_id = $1 AND id = $2", [user, cmd.cardId, cmd.to])
    const version = before.version + 1
    await client.query("UPDATE boards SET version = $2 WHERE user_id = $1", [user, version])
    await client.query("INSERT INTO receipts (user_id, command_id, actor, version) VALUES ($1,$2,$3,$4)", [
      user,
      cmd.commandId,
      actor,
      version,
    ])
    if (injectFailure) throw new InjectedFailure("injected failure before commit")
    await client.query("COMMIT")
    return { version, prev: before.version, cards: touched }
  } catch (e) {
    await client.query("ROLLBACK")
    throw e
  } finally {
    client.release()
  }
}

export async function seedBoard(pool: pg.Pool, user: string, cards: Card[]): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    await client.query("INSERT INTO boards (user_id, version) VALUES ($1, 0)", [user])
    for (const c of cards) {
      await client.query("INSERT INTO cards (user_id, id, stage) VALUES ($1,$2,$3)", [user, c.id, c.stage])
    }
    await client.query("COMMIT")
  } catch (e) {
    await client.query("ROLLBACK")
    throw e
  } finally {
    client.release()
  }
}

async function readJson(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []
  for await (const ch of req) chunks.push(ch as Buffer)
  return JSON.parse(Buffer.concat(chunks).toString("utf8"))
}

export function startServer(pool: pg.Pool, port = 0): Promise<{ server: Server; url: string }> {
  const server = createServer(async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" })
      res.end(JSON.stringify(body))
    }
    try {
      const url = new URL(req.url ?? "/", "http://x")
      if (req.method === "GET" && url.pathname === "/board") {
        return send(200, await getBoard(pool, url.searchParams.get("user")!))
      }
      if (req.method === "POST" && url.pathname === "/seed") {
        const body = await readJson(req)
        await seedBoard(pool, body.user, body.cards)
        return send(200, { ok: true })
      }
      if (req.method === "POST" && url.pathname === "/command") {
        const body = await readJson(req)
        if (!STAGES.includes(body.to as Stage)) return send(422, { error: "bad stage" })
        const ack = await applyCommand(
          pool,
          body.user,
          body.actor,
          { commandId: body.commandId, cardId: body.cardId, to: body.to },
          Boolean(body.injectFailure),
        )
        return send(200, ack)
      }
      send(404, { error: "not found" })
    } catch (e) {
      send(e instanceof InjectedFailure ? 503 : 500, { error: String((e as Error).message) })
    }
  })
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address() as { port: number }
      resolve({ server, url: `http://127.0.0.1:${addr.port}` })
    })
  })
}
