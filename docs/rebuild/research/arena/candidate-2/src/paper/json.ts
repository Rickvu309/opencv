import type { Json } from "../core/ids";
/** An object whose values are all Json; lets op payloads typed as zod outputs flow into DocWrite.payload without a cast. */
export type JsonOf<T extends object> = { readonly [K in keyof T]: T[K] extends Json ? T[K] : never } & Json;
