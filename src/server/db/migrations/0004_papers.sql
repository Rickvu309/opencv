CREATE TABLE "paper_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"paper_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"version" integer NOT NULL,
	"doc" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paper_snapshots_kind" CHECK (kind in ('periodic', 'recovery'))
);
--> statement-breakpoint
CREATE TABLE "paper_steps" (
	"paper_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"client_id" text NOT NULL,
	"seq" integer NOT NULL,
	"step" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paper_steps_paper_id_version_pk" PRIMARY KEY("paper_id","version")
);
--> statement-breakpoint
CREATE TABLE "papers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"doc" jsonb NOT NULL,
	"doc_version" integer DEFAULT 0 NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "papers_kind" CHECK (kind in ('cv', 'letter'))
);
--> statement-breakpoint
ALTER TABLE "favorites" ALTER COLUMN "title" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "paper_snapshots" ADD CONSTRAINT "paper_snapshots_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_steps" ADD CONSTRAINT "paper_steps_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "paper_snapshots_paper" ON "paper_snapshots" USING btree ("paper_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "paper_steps_client_seq" ON "paper_steps" USING btree ("paper_id","client_id","seq");--> statement-breakpoint
CREATE INDEX "papers_user_updated" ON "papers" USING btree ("user_id","updated_at");