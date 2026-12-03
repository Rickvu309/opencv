/**
 * What one POST to a Paper's step log may hold. The route refuses a batch past either limit,
 * and the tab splits its unsaved steps to stay under both.
 */
export const MAX_STEPS_PER_BATCH = 1000

/**
 * The body limit, steps plus the tab's whole text for a `gap` answer. A two-page CV typed as
 * 1,000 steps with its text stays under half of this, which leaves room for a pasted CV
 * without letting one request fill the step log.
 */
export const MAX_STEP_BATCH_BYTES = 1024 * 1024
