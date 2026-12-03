CREATE TYPE "public"."job_stage" AS ENUM('not_now', 'maybe', 'applied', 'interview', 'offer', 'closed');--> statement-breakpoint
CREATE TABLE "job_interviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"job_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"place" text,
	"with_whom" text,
	CONSTRAINT "job_interviews_round_positive" CHECK ("job_interviews"."round" > 0)
);
--> statement-breakpoint
CREATE TABLE "job_steps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"job_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"template" text,
	"label" text,
	"done" boolean DEFAULT false NOT NULL,
	"seeded_for" "job_stage",
	CONSTRAINT "job_steps_text" CHECK ((template is null) <> (label is null)),
	CONSTRAINT "job_steps_template" CHECK (template is null or template in ('save_post', 'tailor_cv', 'send_application', 'follow_up', 'research_company', 'practise_questions', 'read_offer', 'ask_start_date', 'reply'))
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"stage" "job_stage" NOT NULL,
	"role" text NOT NULL,
	"company" text NOT NULL,
	"deadline" date,
	"url" text,
	"canonical_key" text,
	"cv_paper_id" uuid,
	"applied_on" date,
	"sent_paper_id" uuid,
	"follow_up_on" date,
	"reply_by" date,
	"closed_on" date,
	"close_reason" text,
	"not_now_since" date,
	"not_now_why" text,
	"note" text DEFAULT '' NOT NULL,
	"stage_entered_at" timestamp with time zone NOT NULL,
	"last_activity_at" timestamp with time zone NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "jobs_number_positive" CHECK ("jobs"."number" > 0),
	CONSTRAINT "jobs_applied_facts" CHECK (stage <> 'applied' or (applied_on is not null and follow_up_on is not null)),
	CONSTRAINT "jobs_closed_facts" CHECK (stage <> 'closed' or (closed_on is not null)),
	CONSTRAINT "jobs_not_now_facts" CHECK (stage <> 'not_now' or (not_now_since is not null and not_now_why is not null)),
	CONSTRAINT "jobs_close_reason" CHECK (close_reason is null or close_reason in ('missed_deadline', 'not_selected', 'withdrew')),
	CONSTRAINT "jobs_not_now_why" CHECK (not_now_why is null or not_now_why in ('person', 'quiet'))
);
--> statement-breakpoint
DROP TABLE "demo_notes" CASCADE;--> statement-breakpoint
ALTER TABLE "receipts" ADD COLUMN "seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_clock" ADD COLUMN "last_swept_on" date;--> statement-breakpoint
ALTER TABLE "job_interviews" ADD CONSTRAINT "job_interviews_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_steps" ADD CONSTRAINT "job_steps_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_interviews_job" ON "job_interviews" USING btree ("job_id","round");--> statement-breakpoint
CREATE INDEX "job_steps_job" ON "job_steps" USING btree ("job_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_user_number" ON "jobs" USING btree ("user_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_user_canonical_key" ON "jobs" USING btree ("user_id","canonical_key") WHERE "jobs"."deleted_at" is null and "jobs"."canonical_key" is not null;--> statement-breakpoint
CREATE INDEX "jobs_user_stage" ON "jobs" USING btree ("user_id","stage");--> statement-breakpoint
ALTER TABLE "favorites" DROP COLUMN "title";