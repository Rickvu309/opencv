CREATE TABLE "waitlist" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"version" integer NOT NULL,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_ledger" ADD COLUMN "result" jsonb;--> statement-breakpoint
ALTER TABLE "user_clock" ADD COLUMN "limit_zone" text;--> statement-breakpoint
ALTER TABLE "user_clock" ADD COLUMN "limit_week_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_clock" ADD COLUMN "limit_week_end" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_clock" ADD COLUMN "limit_holds" jsonb DEFAULT '{}'::jsonb NOT NULL;