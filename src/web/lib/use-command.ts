import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  type AggregateKind,
  type CommandEnvelope,
  type CommandResponse,
  type Expectation,
  type Slice,
  UNDO_COMMAND,
} from "../../domain/change/index.ts"
import { type CommandId, type ReceiptId, type UserId, idSourceFor } from "../../domain/ids.ts"
import {
  type CommandByName,
  type CommandName,
  type InputOf,
  commandByName,
} from "../../domain/registry.ts"
import type { Refusal } from "../../domain/result.ts"
import { systemClock } from "../../domain/time.ts"
import { reportUnauthorized } from "./session.ts"

/** Every command shares one mutation scope, so they reach the server in the order they were sent. */
export const COMMAND_SCOPE = { id: "commands" }

export class CommandRefused extends Error {
  readonly refusal: Refusal | { readonly code: "unauthenticated" }
  readonly status: number

  constructor(refusal: Refusal | { readonly code: "unauthenticated" }, status: number) {
    super(refusal.code)
    this.refusal = refusal
    this.status = status
  }
}

export async function postCommand(
  name: string,
  envelope: CommandEnvelope,
): Promise<CommandResponse> {
  const res = await fetch(`/api/commands/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(envelope),
  })
  if (res.status === 401) reportUnauthorized()
  const body: unknown = await res.json()
  if (!res.ok) throw new CommandRefused(body as Refusal, res.status)
  return body as CommandResponse
}

type RowOf<N extends CommandName> =
  CommandByName<N>["aggregate"] extends AggregateKind<infer A> ? A : never

/** How a command's rows sit inside one cached query, so the pure `run` can patch it. */
export type Optimistic<N extends CommandName, D> = {
  readonly queryKey: QueryKey
  slice(data: D, input: InputOf<N>): Slice<RowOf<N>>
  merge(data: D, next: Slice<RowOf<N>>): D
}

/** The cache after running the command's own pure `run`, with the ids the server will create. */
export function optimisticData<N extends CommandName, D>(
  name: N,
  data: D,
  input: InputOf<N>,
  commandId: CommandId,
  userId: UserId,
  optimistic: Optimistic<N, D>,
): D {
  const command = commandByName(name)
  if (!command) return data
  const outcome = command.run(optimistic.slice(data, input), input, {
    clock: systemClock(),
    ids: idSourceFor(commandId),
    actor: { kind: "person", userId },
  })
  return outcome.ok
    ? optimistic.merge(data, outcome.value.next as unknown as Slice<RowOf<N>>)
    : data
}

type Variables<N extends CommandName> = {
  readonly input: InputOf<N>
  readonly commandId: CommandId
  readonly expect?: readonly Expectation[]
}

/** Network failures retry with the same command id, which the server replays. Refusals never retry. */
const retry = (failures: number, error: Error) => !(error instanceof CommandRefused) && failures < 3

export function useCommand<N extends CommandName, D = unknown>(
  name: N,
  options: { readonly userId: UserId; readonly optimistic?: Optimistic<N, D> },
) {
  const client = useQueryClient()
  const { optimistic, userId } = options
  const mutation = useMutation({
    scope: COMMAND_SCOPE,
    retry,
    mutationFn: (v: Variables<N>) =>
      postCommand(name, {
        commandId: v.commandId,
        input: v.input,
        expect: v.expect ? [...v.expect] : undefined,
      }),
    onMutate: async (v) => {
      if (!optimistic) return { previous: undefined }
      await client.cancelQueries({ queryKey: optimistic.queryKey })
      const previous = client.getQueryData<D>(optimistic.queryKey)
      if (previous !== undefined) {
        client.setQueryData(
          optimistic.queryKey,
          optimisticData(name, previous, v.input, v.commandId, userId, optimistic),
        )
      }
      return { previous }
    },
    onError: (_error, _v, context) => {
      if (optimistic && context?.previous !== undefined)
        client.setQueryData(optimistic.queryKey, context.previous)
    },
    onSettled: () =>
      optimistic ? client.invalidateQueries({ queryKey: optimistic.queryKey }) : undefined,
  })
  const send = (
    input: InputOf<N>,
    extra: { commandId?: CommandId; expect?: readonly Expectation[] } = {},
  ) =>
    mutation.mutateAsync({
      input,
      commandId: extra.commandId ?? (crypto.randomUUID() as CommandId),
      expect: extra.expect,
    })
  return { ...mutation, send }
}

/** The toast Undo and the Z shortcut. Each click is a new command id. */
export function useUndo(options: { readonly invalidate?: QueryKey } = {}) {
  const client = useQueryClient()
  const mutation = useMutation({
    scope: COMMAND_SCOPE,
    retry,
    mutationFn: (v: { readonly receiptId: ReceiptId; readonly commandId: CommandId }) =>
      postCommand(UNDO_COMMAND, { commandId: v.commandId, input: { receiptId: v.receiptId } }),
    onSettled: () =>
      options.invalidate ? client.invalidateQueries({ queryKey: options.invalidate }) : undefined,
  })
  const undo = (receiptId: ReceiptId) =>
    mutation.mutateAsync({ receiptId, commandId: crypto.randomUUID() as CommandId })
  return { ...mutation, undo }
}
