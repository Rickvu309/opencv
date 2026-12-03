CREATE TABLE "paper_ops" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"paper_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"tool_use_id" text NOT NULL,
	"op" jsonb NOT NULL,
	"status" text NOT NULL,
	"doc_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "paper_ops_status" CHECK (status in ('pending', 'kept', 'undone', 'replaced'))
);
--> statement-breakpoint
ALTER TABLE "coach_chats" ADD COLUMN "paper_id" uuid;--> statement-breakpoint
ALTER TABLE "coach_messages" ADD COLUMN "context" jsonb;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "handle" jsonb;--> statement-breakpoint
ALTER TABLE "papers" ADD COLUMN "typing_ids" text[];--> statement-breakpoint
ALTER TABLE "papers" ADD COLUMN "typing_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paper_ops" ADD CONSTRAINT "paper_ops_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paper_ops_run" ON "paper_ops" USING btree ("user_id","run_id");--> statement-breakpoint
CREATE INDEX "paper_ops_paper" ON "paper_ops" USING btree ("paper_id","status");--> statement-breakpoint
CREATE INDEX "coach_chats_paper" ON "coach_chats" USING btree ("user_id","paper_id");