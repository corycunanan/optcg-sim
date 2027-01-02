-- CreateEnum
CREATE TYPE "UndoMode" AS ENUM ('UNLIMITED', 'ASK_AFTER_REVEAL');

-- AlterTable
ALTER TABLE "lobbies" ADD COLUMN "undo_mode" "UndoMode" NOT NULL DEFAULT 'ASK_AFTER_REVEAL';
