CREATE TABLE "platform"."clinic_seat_limits" (
	"clinic_id" uuid NOT NULL,
	"role_key" varchar(50) NOT NULL,
	"max_users" integer,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinic_seat_limits_clinic_id_role_key_pk" PRIMARY KEY("clinic_id","role_key"),
	CONSTRAINT "clinic_seat_limits_max_check" CHECK ("platform"."clinic_seat_limits"."max_users" IS NULL OR "platform"."clinic_seat_limits"."max_users" BETWEEN 0 AND 10000),
	CONSTRAINT "clinic_seat_limits_admin_check" CHECK ("platform"."clinic_seat_limits"."role_key" <> 'clinic_admin' OR "platform"."clinic_seat_limits"."max_users" IS NULL OR "platform"."clinic_seat_limits"."max_users" >= 1)
);
--> statement-breakpoint
CREATE TABLE "platform"."plan_seat_limits" (
	"plan_id" uuid NOT NULL,
	"role_key" varchar(50) NOT NULL,
	"max_users" integer NOT NULL,
	CONSTRAINT "plan_seat_limits_plan_id_role_key_pk" PRIMARY KEY("plan_id","role_key"),
	CONSTRAINT "plan_seat_limits_max_check" CHECK ("platform"."plan_seat_limits"."max_users" BETWEEN 0 AND 10000),
	CONSTRAINT "plan_seat_limits_admin_check" CHECK ("platform"."plan_seat_limits"."role_key" <> 'clinic_admin' OR "platform"."plan_seat_limits"."max_users" >= 1)
);
--> statement-breakpoint
ALTER TABLE "platform"."clinic_seat_limits" ADD CONSTRAINT "clinic_seat_limits_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "platform"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."plan_seat_limits" ADD CONSTRAINT "plan_seat_limits_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "platform"."plans"("id") ON DELETE cascade ON UPDATE no action;