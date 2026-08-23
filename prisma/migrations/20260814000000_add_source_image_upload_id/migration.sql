-- Additive change: client-supplied idempotency key for safe upload retries
-- (uploads-and-storage.md rule 9, R1/R6). No data loss, no destructive statements.

-- AlterTable
ALTER TABLE "SourceImage" ADD COLUMN "uploadId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SourceImage_uploadId_key" ON "SourceImage"("uploadId");
