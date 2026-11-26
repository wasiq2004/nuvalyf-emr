CREATE TABLE "app"."ai_config" (
	"clinic_id" uuid PRIMARY KEY NOT NULL,
	"openai_key" text,
	"openai_key_hint" varchar(8),
	"openai_model" varchar(80),
	"gemini_key" text,
	"gemini_key_hint" varchar(8),
	"gemini_model" varchar(80),
	"default_provider" varchar(10) DEFAULT 'openai' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_config_default_provider_check" CHECK ("app"."ai_config"."default_provider" IN ('openai', 'gemini'))
);
--> statement-breakpoint
ALTER TABLE "app"."ai_config" ADD CONSTRAINT "ai_config_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "platform"."clinics"("id") ON DELETE restrict ON UPDATE no action;