-- Nullable so the release before this one can still insert sends after a rollback.
ALTER TABLE "login_sends" ADD COLUMN "code_hash" text;--> statement-breakpoint
ALTER TABLE "login_sends" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;