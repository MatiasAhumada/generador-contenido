ALTER TABLE "JobOperation"
ADD COLUMN "provider" TEXT,
ADD COLUMN "model" TEXT,
ADD COLUMN "step" TEXT,
ADD COLUMN "unit" TEXT,
ADD COLUMN "characters" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "simulated" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "MediaArtifact" ADD COLUMN "remoteBucket" TEXT;

CREATE TABLE "JobOperationResolution" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "operationKey" TEXT NOT NULL,
    "actorUserId" INTEGER,
    "outcome" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "providerReference" TEXT,
    "amountUsd" DECIMAL(18,8),
    "reattempt" BOOLEAN NOT NULL DEFAULT false,
    "resultAvailable" BOOLEAN NOT NULL DEFAULT false,
    "requestHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobOperationResolution_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "JobOperationResolution_jobId_operationKey_requestHash_key"
ON "JobOperationResolution"("jobId", "operationKey", "requestHash");

CREATE INDEX "JobOperationResolution_actorUserId_createdAt_idx"
ON "JobOperationResolution"("actorUserId", "createdAt");

ALTER TABLE "JobOperationResolution"
ADD CONSTRAINT "JobOperationResolution_jobId_operationKey_fkey"
FOREIGN KEY ("jobId", "operationKey") REFERENCES "JobOperation"("jobId", "key")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "JobOperationResolution"
ADD CONSTRAINT "JobOperationResolution_actorUserId_fkey"
FOREIGN KEY ("actorUserId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
