ALTER TABLE "dining_tables" ADD COLUMN "camera_id" uuid;--> statement-breakpoint
ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_camera_id_cameras_id_fk" FOREIGN KEY ("camera_id") REFERENCES "public"."cameras"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dining_tables_camera_id_idx" ON "dining_tables" USING btree ("camera_id");