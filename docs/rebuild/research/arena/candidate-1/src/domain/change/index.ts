/**
 * Public entry of the change kernel. Code outside domain/change imports from here only;
 * the oxlint `no-restricted-imports` rule refuses deep imports into any module folder.
 */
export { ABSENT, type Absent, type AggregateKind, type AggregateRow, type FieldChange, type FieldPath, type Json, type RowChange, type Touched, defineAggregate, diffRow } from "./aggregate.ts";
export { type Actor, type AnyCommand, type CoachExposure, type CommandContext, type CommandEnvelope, type CommandSpec, type Effect, type Expectation, type Outcome, type Slice, defineCommand } from "./command.ts";
export { type Receipt, mayUndo, planUndo } from "./receipt.ts";
