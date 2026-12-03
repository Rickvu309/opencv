CREATE TABLE "favorites" (
	"user_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"favorited_at" timestamp with time zone NOT NULL,
	"version" integer NOT NULL,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorites_user_id_target_id_pk" PRIMARY KEY("user_id","target_id"),
	CONSTRAINT "favorites_kind" CHECK (kind in ('paper', 'job'))
);
