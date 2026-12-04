import { type MutationFilters, QueryClient, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useMemo } from "react"
import { onPersonChange, personFetch } from "./session.ts"

/**
 * The only door to TanStack Query (oxlint `no-restricted-imports` holds the others shut).
 *
 * A tab's person can change under it: another tab logs in and the shared cookie moves. Three
 * bugs (OC-05 favorites, OC-10 two tabs, OC-06 board) came from a cache entry or a fetch that
 * answered for the last person. Here every key starts with the person's id and every read
 * goes through `personFetch`, so one person's data can never answer for another.
 */

/** What a cache entry holds for one person, without the person: `["papers"]`, `["paper", id]`. */
export type DataKey = readonly [string, ...string[]]

const keyOf = (personId: string, key: DataKey) => ["person", personId, ...key] as const

/** `fetch` for one person's read. An answer that arrives after the tab's person changed is dropped. */
export type PersonRequest = (path: string, init?: RequestInit) => Promise<Response>

/**
 * A read waits while `enabled` is false, and its answer counts as fresh for `staleTime` ms.
 * `refetchInterval` reads again after that many ms, or never when it gives `false`.
 */
export type PersonQueryOptions<T = unknown> = {
  readonly enabled?: boolean
  readonly staleTime?: number
  readonly refetchInterval?: (data: T | undefined) => number | false
}

const requestFor =
  (personId: string): PersonRequest =>
  (path, init) =>
    personFetch(personId, path, init)

export function usePersonQuery<T>(
  personId: string,
  key: DataKey,
  read: (request: PersonRequest) => Promise<T>,
  { refetchInterval, ...options }: PersonQueryOptions<T> = {},
) {
  return useQuery<T>({
    ...options,
    ...(refetchInterval && {
      refetchInterval: (query) => refetchInterval(query.state.data),
    }),
    queryKey: keyOf(personId, key),
    queryFn: () => read(requestFor(personId)),
  })
}

/** Reads and patches one person's cache entries, for optimistic changes and refetches. */
export function usePersonCache(personId: string) {
  const client = useQueryClient()
  return useMemo(
    () => ({
      get: <T>(key: DataKey) => client.getQueryData<T>(keyOf(personId, key)),
      set: <T>(key: DataKey, update: (data: T | undefined) => T | undefined) =>
        client.setQueryData<T>(keyOf(personId, key), update),
      cancel: (key: DataKey) => client.cancelQueries({ queryKey: keyOf(personId, key) }),
      invalidate: (key: DataKey) => client.invalidateQueries({ queryKey: keyOf(personId, key) }),
      prefetch: <T>(
        key: DataKey,
        read: (request: PersonRequest) => Promise<T>,
        options: Pick<PersonQueryOptions, "staleTime"> = {},
      ) =>
        client.prefetchQuery({
          ...options,
          queryKey: keyOf(personId, key),
          queryFn: () => read(requestFor(personId)),
        }),
      isMutating: (filters: MutationFilters) => client.isMutating(filters),
    }),
    [client, personId],
  )
}

/** Refetches everything on screen, once the session watch has confirmed the tab's person. */
export function useRefetchAll(): () => Promise<void> {
  const client = useQueryClient()
  return useCallback(() => client.invalidateQueries(), [client])
}

/** The app's one client. The session watch refetches on focus, so queries don't on their own. */
export function appQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false } },
  })
  onPersonChange(() => client.clear())
  return client
}
