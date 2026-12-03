import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "reviews" ALTER COLUMN "text" DROP NOT NULL;
  ALTER TABLE "reviews" ADD COLUMN "audio_id" uuid;
  ALTER TABLE "reviews" ADD CONSTRAINT "reviews_audio_id_media_id_fk" FOREIGN KEY ("audio_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "reviews_audio_idx" ON "reviews" USING btree ("audio_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "reviews" DROP CONSTRAINT "reviews_audio_id_media_id_fk";
  
  DROP INDEX "reviews_audio_idx";
  UPDATE "reviews" SET "text" = '' WHERE "text" IS NULL;
  ALTER TABLE "reviews" ALTER COLUMN "text" SET NOT NULL;
  ALTER TABLE "reviews" DROP COLUMN "audio_id";`)
}
