-- Phase 8: admin & owner system
ALTER TYPE "NotificationType" ADD VALUE 'REPORT_UPDATE';
ALTER TABLE "ModerationAction" ADD COLUMN "metadata" JSONB;
