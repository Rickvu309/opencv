/** Settings, favorites, waitlist. Small, but in the registry so they get idempotency and receipts like everything else. */
import { z } from "zod";
import { commandMap, defineCommand, type Applied } from "../core/command";
import { Zone } from "../core/time";

export const prefsSet = defineCommand({
  name: "prefs.set",
  input: z.object({
    timeZone: Zone, startPage: z.enum(["coach", "paper", "apply"]), notifyEmail: z.boolean(), notifyBrowser: z.boolean(), uiLanguage: z.enum(["en", "vi"]),
  }).partial(),
  coach: "never",
  bumps: ["board"], // the zone changes every stamp on the board
  lock: () => [],
  apply: (): Applied<null> => { throw new Error("not implemented"); }, // TODO: one FieldWrite per key on user_prefs
});

export const waitlistJoin = defineCommand({
  name: "waitlist.join",
  input: z.object({ email: z.email() }),
  coach: "never",
  bumps: [],
  lock: () => [],
  apply: (): Applied<null> => { throw new Error("not implemented"); }, // TODO: CreateWrite waitlist (unique on user), email confirmation enqueued post-commit. Joining twice replays.
});

export const favoriteToggle = defineCommand({
  name: "favorite.toggle",
  input: z.object({ kind: z.enum(["paper", "job", "chat"]), id: z.uuid() }),
  coach: "never",
  bumps: [],
  lock: () => [],
  apply: (): Applied<null> => { throw new Error("not implemented"); },
});

export const accountCommands = commandMap(prefsSet, waitlistJoin, favoriteToggle);
// account.export / account.delete are jobs started by a record command (actor: person) and finished by system commands; not sketched.
