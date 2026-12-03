import Anthropic from "@anthropic-ai/sdk"
import type { RunEvent } from "../../domain/coach/events.ts"
import type { TranscriptEntry, UsagePurpose } from "../db/schema/coach.ts"

export type ModelUsage = {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}

/**
 * One call that must answer in a JSON schema. The document is untrusted text, such as a job
 * post, and reaches the model as a document block, never as instructions.
 */
export type StructuredCall = {
  readonly purpose: UsagePurpose
  readonly model: string
  readonly system: string
  readonly document: string
  readonly instruction: string
  readonly schema: Record<string, unknown>
  readonly maxTokens: number
  /** Overrides the client's 20-second limit for a call with a long answer, such as an import. */
  readonly timeoutMs?: number
}

export type StructuredReply =
  | {
      readonly ok: true
      readonly model: string
      readonly output: unknown
      readonly usage: ModelUsage
    }
  | {
      readonly ok: false
      readonly model: string
      readonly reason: "refusal" | "max_tokens" | "unparseable" | "unavailable"
      readonly usage: ModelUsage | null
    }

/** A tool as the API takes it. Only write tools are strict, per gate G3. */
export type ToolDefinition = {
  readonly name: string
  readonly description: string
  readonly input_schema: Record<string, unknown>
  readonly strict?: true
}

/** One Coach model call: the run's conversation so far, streamed, with text passed to `onText`. */
export type CoachTurnCall = {
  readonly model: string
  readonly system: string
  readonly tools: readonly ToolDefinition[]
  readonly messages: readonly TranscriptEntry[]
  readonly maxTokens: number
  readonly signal: AbortSignal
  readonly onText: (delta: string) => void
  /** Run steps and artifacts a fake scenario plays from its fixture. The real model has none. */
  readonly onEvent?: (event: RunEvent) => void
}

export type ToolUse = { readonly id: string; readonly name: string; readonly input: unknown }

export type CoachTurn =
  | {
      readonly ok: true
      readonly model: string
      /** The assistant message content exactly as returned, thinking blocks included, to send back unchanged. */
      readonly content: unknown[]
      readonly toolUses: readonly ToolUse[]
      readonly usage: ModelUsage
    }
  | {
      readonly ok: false
      readonly model: string
      readonly reason: "refusal" | "max_tokens" | "unavailable" | "aborted"
      readonly usage: ModelUsage | null
    }

/** The one door to a model. `COACH_RUNTIME` picks the real client or the fake. */
export interface ModelClient {
  readonly runtime: "anthropic" | "fake"
  structured(call: StructuredCall): Promise<StructuredReply>
  coachTurn(call: CoachTurnCall): Promise<CoachTurn>
}

export function anthropicClient(apiKey: string): ModelClient {
  const client = new Anthropic({ apiKey, timeout: 20_000, maxRetries: 1 })
  return {
    runtime: "anthropic",
    async structured(call) {
      let message: Anthropic.Message
      try {
        message = await client.messages.create(
          {
            model: call.model,
            max_tokens: call.maxTokens,
            system: call.system,
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "document",
                    source: { type: "text", media_type: "text/plain", data: call.document },
                  },
                  { type: "text", text: call.instruction },
                ],
              },
            ],
            output_config: { effort: "low", format: { type: "json_schema", schema: call.schema } },
          },
          call.timeoutMs ? { timeout: call.timeoutMs } : undefined,
        )
      } catch (error) {
        if (error instanceof Anthropic.APIError) {
          console.error(`model call failed: ${error.name} ${error.status ?? ""}`)
          return { ok: false, model: call.model, reason: "unavailable", usage: null }
        }
        throw error
      }
      const usage = usageOf(message.usage)
      if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
        return { ok: false, model: message.model, reason: message.stop_reason, usage }
      }
      const text = message.content.find((block) => block.type === "text")?.text
      try {
        return { ok: true, model: message.model, output: JSON.parse(text ?? ""), usage }
      } catch {
        return { ok: false, model: message.model, reason: "unparseable", usage }
      }
    },

    async coachTurn(call) {
      let message: Anthropic.Beta.BetaMessage
      try {
        const stream = client.beta.messages.stream(
          {
            model: call.model,
            max_tokens: call.maxTokens,
            // The tools render before the system prompt, so this one breakpoint caches both.
            system: [{ type: "text", text: call.system, cache_control: { type: "ephemeral" } }],
            tools: call.tools as Anthropic.Beta.BetaTool[],
            tool_choice: { type: "auto" },
            thinking: { type: "adaptive" },
            output_config: { effort: "medium" },
            messages: call.messages as Anthropic.Beta.BetaMessageParam[],
            cache_control: { type: "ephemeral" },
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
          },
          { signal: call.signal, timeout: 120_000 },
        )
        stream.on("text", call.onText)
        message = await stream.finalMessage()
      } catch (error) {
        if (call.signal.aborted)
          return { ok: false, model: call.model, reason: "aborted", usage: null }
        if (error instanceof Anthropic.APIError) {
          console.error(`coach model call failed: ${error.name} ${error.status ?? ""}`)
          return { ok: false, model: call.model, reason: "unavailable", usage: null }
        }
        throw error
      }
      const usage = usageOf(message.usage)
      if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") {
        return { ok: false, model: message.model, reason: message.stop_reason, usage }
      }
      return {
        ok: true,
        model: message.model,
        content: message.content,
        toolUses: message.content.flatMap((block) =>
          block.type === "tool_use" ? [{ id: block.id, name: block.name, input: block.input }] : [],
        ),
        usage,
      }
    },
  }
}

function usageOf(usage: Anthropic.Usage | Anthropic.Beta.BetaUsage): ModelUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  }
}
