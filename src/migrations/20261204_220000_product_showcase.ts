import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/** Rename in place: IDs, media, captions, posters and ordering survive unchanged. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "products_videos" RENAME TO "products_showcase_media";
    ALTER TABLE "products_showcase_media" RENAME COLUMN "video_id" TO "media_id";
    ALTER TABLE "products_showcase_media" ALTER COLUMN "caption" DROP NOT NULL;
    ALTER TABLE "products_showcase_media" ADD COLUMN "alt" varchar;
    ALTER TABLE "products" ADD COLUMN "showcase_heading" varchar DEFAULT 'Le sac sous tous ses angles';
    ALTER TABLE "products" ADD COLUMN "showcase_introduction" varchar;
    ALTER TABLE "products_showcase_media" RENAME CONSTRAINT "products_videos_video_id_media_id_fk" TO "products_showcase_media_media_id_media_id_fk";
    ALTER TABLE "products_showcase_media" RENAME CONSTRAINT "products_videos_poster_id_media_id_fk" TO "products_showcase_media_poster_id_media_id_fk";
    ALTER TABLE "products_showcase_media" RENAME CONSTRAINT "products_videos_parent_id_fk" TO "products_showcase_media_parent_id_fk";
    ALTER INDEX "products_videos_order_idx" RENAME TO "products_showcase_media_order_idx";
    ALTER INDEX "products_videos_parent_id_idx" RENAME TO "products_showcase_media_parent_id_idx";
    ALTER INDEX "products_videos_video_idx" RENAME TO "products_showcase_media_media_idx";
    ALTER INDEX "products_videos_poster_idx" RENAME TO "products_showcase_media_poster_idx";
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Refuse a rollback that would silently discard newly authored showcase content.
  await db.execute(sql`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "products_showcase_media" s JOIN "media" m ON m.id = s.media_id WHERE m.mime_type NOT LIKE 'video/%' OR s.alt IS NOT NULL)
      OR EXISTS (SELECT 1 FROM "products" WHERE showcase_introduction IS NOT NULL OR (showcase_heading IS NOT NULL AND showcase_heading <> 'Le sac sous tous ses angles'))
      THEN RAISE EXCEPTION 'Export new showcase content before rolling back this migration'; END IF;
    END $$;
    UPDATE "products_showcase_media" SET caption = '' WHERE caption IS NULL;
    ALTER TABLE "products_showcase_media" ALTER COLUMN "caption" SET NOT NULL;
    ALTER TABLE "products_showcase_media" DROP COLUMN "alt";
    ALTER TABLE "products" DROP COLUMN "showcase_heading";
    ALTER TABLE "products" DROP COLUMN "showcase_introduction";
    ALTER TABLE "products_showcase_media" RENAME CONSTRAINT "products_showcase_media_media_id_media_id_fk" TO "products_videos_video_id_media_id_fk";
    ALTER TABLE "products_showcase_media" RENAME CONSTRAINT "products_showcase_media_poster_id_media_id_fk" TO "products_videos_poster_id_media_id_fk";
    ALTER TABLE "products_showcase_media" RENAME CONSTRAINT "products_showcase_media_parent_id_fk" TO "products_videos_parent_id_fk";
    ALTER INDEX "products_showcase_media_order_idx" RENAME TO "products_videos_order_idx";
    ALTER INDEX "products_showcase_media_parent_id_idx" RENAME TO "products_videos_parent_id_idx";
    ALTER INDEX "products_showcase_media_media_idx" RENAME TO "products_videos_video_idx";
    ALTER INDEX "products_showcase_media_poster_idx" RENAME TO "products_videos_poster_idx";
    ALTER TABLE "products_showcase_media" RENAME COLUMN "media_id" TO "video_id";
    ALTER TABLE "products_showcase_media" RENAME TO "products_videos";
  `)
}
