/** Local stub for Better Auth: only the surface server/session.ts touches. */
declare module "better-auth" {
  export interface Session { user: { id: string; email: string; name: string | null }; session: { id: string; expiresAt: Date } }
  export interface Auth {
    api: { getSession(args: { headers: Headers }): Promise<Session | null> };
    handler(req: Request): Promise<Response>;
    options: { advanced?: { cookiePrefix?: string } };
  }
  export function betterAuth(options: unknown): Auth;
}
