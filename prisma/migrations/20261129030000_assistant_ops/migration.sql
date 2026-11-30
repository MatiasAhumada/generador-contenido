ALTER TABLE "Job" ALTER COLUMN "projectId" DROP NOT NULL;

CREATE TABLE "ProviderSecret" (
  "studioId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "ciphertext" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "ProviderSecret_pkey" PRIMARY KEY ("studioId", "provider"),
  CONSTRAINT "ProviderSecret_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AssistantChat" (
  "id" TEXT NOT NULL,
  "studioId" TEXT NOT NULL,
  "closedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AssistantChat_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssistantChat_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AssistantChat_studioId_closedAt_updatedAt_idx" ON "AssistantChat"("studioId", "closedAt", "updatedAt");

CREATE TABLE "AssistantTurn" (
  "chatId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "jobId" TEXT NOT NULL,
  "question" TEXT NOT NULL,
  "context" JSONB NOT NULL,
  "projectKey" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssistantTurn_pkey" PRIMARY KEY ("chatId", "number"),
  CONSTRAINT "AssistantTurn_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "AssistantChat"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AssistantTurn_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AssistantTurn_jobId_key" ON "AssistantTurn"("jobId");

CREATE TABLE "AdjustmentRating" (
  "studioId" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "step" TEXT NOT NULL,
  "value" INTEGER NOT NULL,
  "note" TEXT NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AdjustmentRating_pkey" PRIMARY KEY ("jobId", "step"),
  CONSTRAINT "AdjustmentRating_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AdjustmentRating_jobId_step_fkey" FOREIGN KEY ("jobId", "step") REFERENCES "JobObservation"("jobId", "step") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AdjustmentRating_studioId_step_idx" ON "AdjustmentRating"("studioId", "step");

CREATE TABLE "WorkerPresence" (
  "id" TEXT NOT NULL,
  "mode" TEXT NOT NULL,
  "seenAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "WorkerPresence_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WorkerPresence_seenAt_idx" ON "WorkerPresence"("seenAt");
