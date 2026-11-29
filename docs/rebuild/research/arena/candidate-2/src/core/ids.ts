/**
 * Every id that crosses a context boundary is declared here, once, as a zod brand.
 * `Id.parse(raw)` is the only way to make one, so a parsed value is proof of shape.
 * Contexts never import each other; they share ids and time through `core`.
 */
import { z } from "zod";

const uuid = <B extends string>() => z.uuid().brand<B>();

export const UserId = uuid<"UserId">();
export type UserId = z.infer<typeof UserId>;
export const JobId = uuid<"JobId">();
export type JobId = z.infer<typeof JobId>;
export const PaperId = uuid<"PaperId">();
export type PaperId = z.infer<typeof PaperId>;
export const BlockId = uuid<"BlockId">();
export type BlockId = z.infer<typeof BlockId>;
/** One id per Coach tool call that wrote a suggestion. Never reused across runs. */
export const ChangeId = uuid<"ChangeId">();
export type ChangeId = z.infer<typeof ChangeId>;
export const RunId = uuid<"RunId">();
export type RunId = z.infer<typeof RunId>;
export const ChatId = uuid<"ChatId">();
export type ChatId = z.infer<typeof ChatId>;
export const ReceiptId = uuid<"ReceiptId">();
export type ReceiptId = z.infer<typeof ReceiptId>;
export const SnapshotId = uuid<"SnapshotId">();
export type SnapshotId = z.infer<typeof SnapshotId>;
/**
 * Idempotency key. Person and system actors mint it client-side or by rule;
 * the Coach never sees one: the dispatcher derives it from (runId, toolUseId).
 * It is NOT part of any command's `input`, so no tool schema ever asks for it.
 */
export const CommandId = z.string().min(8).max(128).brand<"CommandId">();
export type CommandId = z.infer<typeof CommandId>;

export type Json = null | boolean | number | string | readonly Json[] | { readonly [k: string]: Json };
