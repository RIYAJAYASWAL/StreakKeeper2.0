/*
  Warnings:

  - You are about to drop the column `journalId` on the `XpEvent` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('STREAK_FREEZE_ALERT', 'DAILY_CHECKIN_REMINDER', 'JOURNAL_REACTION', 'JOURNAL_COMMENT', 'WEEKLY_DIGEST');

-- DropIndex
DROP INDEX "XpEvent_journalId_idx";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "notifCommunityActivity" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifDailyCheckIn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifFreezeAlerts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifWeeklyDigest" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "XpEvent" DROP COLUMN "journalId";

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT,
    "dedupeKey" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
