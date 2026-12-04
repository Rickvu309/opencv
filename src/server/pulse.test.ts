import { describe, expect, it } from "vitest"
import { UserId } from "../domain/ids.ts"
import { PULSE_CHANNEL, type Pulse, startPulseHub } from "./pulse.ts"

const linh = UserId.parse("1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b")

async function hubWithFakeListen() {
  let send: (payload: string) => void = () => undefined
  const hub = await startPulseHub({
    listen: async (channel, onPayload) => {
      expect(channel).toBe(PULSE_CHANNEL)
      send = onPayload
      return async () => undefined
    },
  })
  const notify = (version: number) => send(JSON.stringify({ userId: linh, kind: "clock", version }))
  return { hub, notify }
}

describe("pulse hub", () => {
  it("keeps delivering to a reopened stream after the old stream unsubscribes twice", async () => {
    const { hub, notify } = await hubWithFakeListen()
    const oldStream: Pulse[] = []
    const unsubscribeOld = hub.subscribe(linh, (p) => oldStream.push(p))
    unsubscribeOld()

    const newStream: Pulse[] = []
    hub.subscribe(linh, (p) => newStream.push(p))
    unsubscribeOld()
    notify(7)

    expect(oldStream).toEqual([])
    expect(newStream).toEqual([{ kind: "clock", version: 7 }])
  })
})
