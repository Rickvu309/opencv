/** Public entry of the Paper domain. */
export { CONTAINER_BLOCKS, Design, type BlockSuggestion, type DocAttrs, SECTION_KINDS, type SuggestionTag, TEXT_BLOCKS, paperSchema } from "./schema.ts";
export { CoachOp, NewBlock, type OpPlan, type OpRefusal, type PaperOutline, outline, planCoachOp, sameText } from "./ops.ts";
export { type Decision, type PendingChange, type Projection, type ResolveTarget, pendingChanges, planResolve, project } from "./suggestions.ts";
export { type FitHint, type FitStatus, type FitVerdict, fitAssistSteps, fitStatus } from "./fit.ts";
export { PAPER_COMMANDS, type PaperMeta, paperAggregate, paperCreate, paperDelete, paperDuplicate, paperRename } from "./meta.ts";
