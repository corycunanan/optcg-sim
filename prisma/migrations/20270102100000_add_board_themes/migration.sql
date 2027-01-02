-- AlterTable
ALTER TABLE "users" ADD COLUMN "board_theme_id" TEXT;

-- CreateTable
CREATE TABLE "board_themes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "board_themes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_theme_images" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "content_type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_theme_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "board_themes_user_id_idx" ON "board_themes"("user_id");

-- CreateIndex
CREATE INDEX "board_theme_images_user_id_idx" ON "board_theme_images"("user_id");

-- AddForeignKey
ALTER TABLE "board_themes" ADD CONSTRAINT "board_themes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_theme_images" ADD CONSTRAINT "board_theme_images_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
