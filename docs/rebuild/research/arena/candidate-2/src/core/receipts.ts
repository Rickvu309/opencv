/** The undo commands. Bodies live in server/dispatch.ts (they need a Probe); contracts and Coach exposure live here. */
import { z } from "zod";
import { commandMap, defineIntrinsic } from "./command";
import { ReceiptId, RunId } from "./ids";

export const receiptUndo = defineIntrinsic({
  name: "receipt.undo",
  input: z.object({ receiptId: ReceiptId }),
  coach: { policy: "auto", describe: "Undo one change you made earlier in this run." },
  bumps: ["board"],
});
/** W2.8 "Undo changes": every live receipt of the run, newest first, atomically. Covers Apply field effects AND Paper suggestions in one list. */
export const receiptUndoRun = defineIntrinsic({
  name: "receipt.undoRun",
  input: z.object({ runId: RunId }),
  coach: "never",
  bumps: ["board"],
});
export const receiptMarkSeen = defineIntrinsic({
  name: "receipt.markSeen",
  input: z.object({ receiptIds: z.array(ReceiptId).min(1).max(100) }),
  coach: "never",
  bumps: [],
});
export const receiptCommands = commandMap(receiptUndo, receiptUndoRun, receiptMarkSeen);
