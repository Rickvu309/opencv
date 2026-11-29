/*
 * USAGE: the Apply board in the browser and on the server.
 */
import { type BoardSnapshot, type BoardState, STAGES, decideSnapshot, onPulse, orderColumn, stampFor, view } from "../domain/apply/index.ts";
import type { UserId } from "../domain/ids.ts";
import { type Clock, clockAt, type Instant, type Zone } from "../domain/time.ts";
import { readBoard, sweepQuiet } from "../server/apply/board.ts";
import { withUserTx } from "../server/db/index.ts";
import type { Pulse } from "../server/pulse.ts";

// 1. Server, GET /api/board: sweep (at most daily, own tx), then a pure read.
export async function getBoard(userId: UserId, now: Instant, zone: Zone): Promise<BoardSnapshot> {
  const clock = clockAt(now, zone);
  await sweepQuiet(userId, clock);
  return withUserTx(userId, "user_clock", (tx) => readBoard(tx));
}

// 2. Browser, the board query's select: the snap-back rule decides; nothing else touches the cache.
export function onBoardFetched(state: BoardState, snapshot: BoardSnapshot): BoardState | "dropped" {
  return decideSnapshot(state, snapshot) === "apply" ? { ...state, acked: snapshot.version, confirmed: new Map(snapshot.cards.map((c) => [c.id, c])) } : "dropped";
}

// 3. Browser, the /api/pulse stream: a Coach move or another device's write marks the board stale.
export function onServerPulse(state: BoardState, pulse: Pulse): BoardState {
  return pulse.kind === "board" ? onPulse(state, pulse.version) : state;
}

// 4. Render: column order and stamps are derived, in the user's profile zone (not the browser's).
export function columns(state: BoardState, clock: Clock) {
  const cards = [...view(state).values()];
  return STAGES.map((stage) => ({
    stage: stage.id,
    cards: orderColumn(stage.id, cards.filter((c) => c.stage === stage.id), clock.today).map((card) => ({ card, stamp: stampFor(card, clock) })),
  }));
}
