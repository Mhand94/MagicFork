CREATE TYPE "public"."call_channel" AS ENUM('phone', 'simulator');--> statement-breakpoint
CREATE TYPE "public"."call_outcome" AS ENUM('in_progress', 'reservation_created', 'reservation_cancelled', 'transferred', 'information', 'missed');--> statement-breakpoint
CREATE TYPE "public"."reservation_source" AS ENUM('phone_agent', 'staff');--> statement-breakpoint
CREATE TYPE "public"."reservation_status" AS ENUM('confirmed', 'seated', 'completed', 'cancelled', 'no_show');--> statement-breakpoint
CREATE TABLE "calls" (
	"id" text PRIMARY KEY NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"channel" "call_channel" NOT NULL,
	"caller_phone" text,
	"outcome" "call_outcome" DEFAULT 'in_progress' NOT NULL,
	"transcript" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"table_id" uuid,
	"guest_name" text NOT NULL,
	"phone" text,
	"party_size" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"duration_min" integer NOT NULL,
	"status" "reservation_status" DEFAULT 'confirmed' NOT NULL,
	"source" "reservation_source" NOT NULL,
	"notes" text,
	"call_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservations_party_size_range" CHECK ("reservations"."party_size" >= 1 and "reservations"."party_size" <= 100),
	CONSTRAINT "reservations_duration_range" CHECK ("reservations"."duration_min" >= 15 and "reservations"."duration_min" <= 600)
);
--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "phone_number" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "agent_settings" jsonb;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_table_id_dining_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."dining_tables"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calls_restaurant_started_idx" ON "calls" USING btree ("restaurant_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reservations_restaurant_starts_idx" ON "reservations" USING btree ("restaurant_id","starts_at");--> statement-breakpoint
CREATE INDEX "reservations_table_starts_idx" ON "reservations" USING btree ("table_id","starts_at");--> statement-breakpoint
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_phone_number_unique" UNIQUE("phone_number");