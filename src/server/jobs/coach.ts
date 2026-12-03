import { PgBoss } from "pg-boss"
import { type CoachDeps, recoverRuns } from "../coach/run.ts"

const QUEUE = "coach-recover"
const LOCAL_SCAN_MS = 15_000

/**
 * Runs start in-process at once, because pg-boss polling would miss the first-event budget.
 * This job only recovers: each minute it hands every run with a lapsed lease, or a queued run
 * a crash left behind, to this replica. Claiming a run is a conditional update, so two
 * replicas recovering at once still run it once.
 */
export async function startCoachRecovery(
  url: string | undefined,
  deps: CoachDeps,
): Promise<() => Promise<void>> {
  await recoverRuns(deps)
  if (!url) {
    const timer = setInterval(() => void recoverRuns(deps), LOCAL_SCAN_MS)
    return async () => clearInterval(timer)
  }
  const boss = new PgBoss(url)
  boss.on("error", (error) => console.error("pg-boss", error))
  await boss.start()
  await boss.createQueue(QUEUE)
  await boss.schedule(QUEUE, "* * * * *")
  await boss.work(QUEUE, async () => {
    const found = await recoverRuns(deps)
    if (found > 0) console.log(`coach recovery: picked up ${found} runs`)
  })
  return () => boss.stop({ graceful: true })
}
