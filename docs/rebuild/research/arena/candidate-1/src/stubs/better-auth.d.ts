// Local stub for Better Auth 1.7.29. Only the call the public site needs.
declare module "better-auth" {
  export type Session = { readonly user: { readonly id: string; readonly email: string }; readonly session: { readonly expiresAt: Date } };
  export interface Auth {
    readonly api: { getSession(input: { headers: Headers }): Promise<Session | null> };
  }
}
