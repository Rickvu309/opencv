CREATE TABLE "receipts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"command_id" uuid NOT NULL,
	"command" text NOT NULL,
	"input_hash" text NOT NULL,
	"actor" jsonb NOT NULL,
	"run_id" uuid,
	"touched" jsonb NOT NULL,
	"undoes" uuid,
	"response" jsonb NOT NULL,
	"board_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_clock" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"board_version" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "demo_notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"version" integer NOT NULL,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_user_command" ON "receipts" USING btree ("user_id","command_id");--> statement-breakpoint
CREATE INDEX "receipts_user_run" ON "receipts" USING btree ("user_id","run_id");--> statement-breakpoint
CREATE INDEX "demo_notes_user" ON "demo_notes" USING btree ("user_id");