import { parentPort, workerData } from "node:worker_threads"

// Answers, then fails the way a heap overflow does after the parent stopped listening.
parentPort?.postMessage(1)
if (workerData === "oom") {
  const hog: number[][] = []
  for (;;) hog.push(Array.from({ length: 1e6 }, (_, i) => i))
}
throw new Error("late failure")
