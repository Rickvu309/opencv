import { z } from "zod"

export const PaperId = z.uuid().brand<"PaperId">()
export type PaperId = z.infer<typeof PaperId>

/** A node that holds text. A Coach text edit names one of these. */
export type TextBlockId = string & z.$brand<"TextBlockId">
/** A list or list item. A Coach move or delete names one of these, or a paragraph. */
export type ContainerId = string & z.$brand<"ContainerId">

/** The node types that hold text. Every other id-carrying node is a container. */
export const TEXT_BLOCK_TYPES = ["paragraph"] as const

export const CONTAINER_TYPES = ["list", "listItem"] as const

export const ID_NODE_TYPES: readonly string[] = [...TEXT_BLOCK_TYPES, ...CONTAINER_TYPES]

/** Makes a new block id. The server and the commands pass a deterministic one; the editor passes a random one. */
export type NewBlockId = () => string
