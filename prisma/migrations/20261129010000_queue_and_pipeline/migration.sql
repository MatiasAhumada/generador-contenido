-- CreateEnum
CREATE TYPE "JobState" AS ENUM ('queued', 'running', 'succeeded', 'failed', 'canceled', 'review');

-- CreateEnum
CREATE TYPE "OperationState" AS ENUM ('inFlight', 'completed', 'rejected', 'uncertain');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "budgetUsd" DECIMAL(18,8);

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "projectKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" "JobState" NOT NULL DEFAULT 'queued',
    "payload" JSONB NOT NULL,
    "steps" TEXT[],
    "cursor" INTEGER NOT NULL DEFAULT 0,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "phase" TEXT,
    "message" TEXT NOT NULL,
    "errorCode" TEXT,
    "result" JSONB,
    "dedupeKey" TEXT,
    "inputHash" TEXT NOT NULL,
    "usesVoice" BOOLEAN NOT NULL DEFAULT false,
    "usesCodex" BOOLEAN NOT NULL DEFAULT false,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "estimatedMs" INTEGER NOT NULL,
    "leaseId" TEXT,
    "leaseUntil" TIMESTAMPTZ(3),
    "heartbeatAt" TIMESTAMPTZ(3),
    "cancelAt" TIMESTAMPTZ(3),
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobEvent" (
    "jobId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "event" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobEvent_pkey" PRIMARY KEY ("jobId","sequence")
);

-- CreateTable
CREATE TABLE "JobOperation" (
    "jobId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "state" "OperationState" NOT NULL,
    "attempt" INTEGER NOT NULL,
    "amountUsd" DECIMAL(18,8) NOT NULL,
    "receipt" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "JobOperation_pkey" PRIMARY KEY ("jobId","key")
);

-- CreateTable
CREATE TABLE "JobObservation" (
    "jobId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "elapsedMs" INTEGER NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobObservation_pkey" PRIMARY KEY ("jobId","step")
);

-- CreateTable
CREATE TABLE "CostEvent" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "projectId" TEXT,
    "projectKey" TEXT NOT NULL,
    "operationKey" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "unit" TEXT,
    "characters" INTEGER NOT NULL,
    "amountUsd" DECIMAL(18,8) NOT NULL,
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CostEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioTariff" (
    "studioId" TEXT NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "StudioTariff_pkey" PRIMARY KEY ("studioId")
);

-- CreateIndex
CREATE INDEX "Job_state_availableAt_createdAt_idx" ON "Job"("state", "availableAt", "createdAt");

-- CreateIndex
CREATE INDEX "Job_state_leaseUntil_idx" ON "Job"("state", "leaseUntil");

-- CreateIndex
CREATE INDEX "Job_projectId_state_idx" ON "Job"("projectId", "state");

-- CreateIndex
CREATE INDEX "Job_studioId_createdAt_idx" ON "Job"("studioId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Job_studioId_dedupeKey_key" ON "Job"("studioId", "dedupeKey");

-- CreateIndex
CREATE INDEX "JobOperation_state_idx" ON "JobOperation"("state");

-- CreateIndex
CREATE UNIQUE INDEX "CostEvent_operationKey_key" ON "CostEvent"("operationKey");

-- CreateIndex
CREATE INDEX "CostEvent_studioId_createdAt_idx" ON "CostEvent"("studioId", "createdAt");

-- CreateIndex
CREATE INDEX "CostEvent_projectId_createdAt_idx" ON "CostEvent"("projectId", "createdAt");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobEvent" ADD CONSTRAINT "JobEvent_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobOperation" ADD CONSTRAINT "JobOperation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobObservation" ADD CONSTRAINT "JobObservation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEvent" ADD CONSTRAINT "CostEvent_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEvent" ADD CONSTRAINT "CostEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioTariff" ADD CONSTRAINT "StudioTariff_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Job_one_active_project" ON "Job" ("projectId") WHERE "state" IN ('queued', 'running');
