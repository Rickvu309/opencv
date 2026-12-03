-- Old sends carry no code hash; they only feed one-hour send limits, so they are dropped.
DELETE FROM "login_sends";--> statement-breakpoint
ALTER TABLE "login_sends" ADD COLUMN "code_hash" text NOT NULL;--> statement-breakpoint
ALTER TABLE "login_sends" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;