export const STAGES = ["not_now", "maybe", "applied", "interview", "offer", "closed"] as const
export type Stage = (typeof STAGES)[number]

export type Card = { id: string; stage: Stage }
export type MoveCommand = { commandId: string; cardId: string; to: Stage }

export type Ack = { version: number; prev: number; cards: Card[] }
export type Snapshot = { version: number; cards: Card[] }

export function run(cards: readonly Card[], cmd: MoveCommand): Card[] {
  return cards.map((c) => (c.id === cmd.cardId ? { ...c, stage: cmd.to } : c))
}
