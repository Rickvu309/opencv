ALTER TABLE "paper_snapshots" DROP CONSTRAINT "paper_snapshots_kind";--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "sent_snapshot_id" uuid;--> statement-breakpoint
ALTER TABLE "paper_snapshots" ADD CONSTRAINT "paper_snapshots_kind" CHECK (kind in ('periodic', 'recovery', 'sent'));