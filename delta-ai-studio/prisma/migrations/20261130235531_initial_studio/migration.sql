-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('user', 'admin');

-- CreateEnum
CREATE TYPE "JobState" AS ENUM ('queued', 'running', 'succeeded', 'failed', 'canceled', 'review');

-- CreateEnum
CREATE TYPE "OperationState" AS ENUM ('inFlight', 'completed', 'rejected', 'uncertain');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "username" TEXT NOT NULL,
    "displayName" TEXT,
    "email" TEXT,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'user',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastLoginAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Studio" (
    "id" TEXT NOT NULL,
    "ownerId" INTEGER NOT NULL,

    CONSTRAINT "Studio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "digest" TEXT NOT NULL,
    "userId" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "LoginLimit" (
    "bucket" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "resetAt" TIMESTAMPTZ(3) NOT NULL,
    "lockedUntil" TIMESTAMPTZ(3),

    CONSTRAINT "LoginLimit_pkey" PRIMARY KEY ("bucket")
);

-- CreateTable
CREATE TABLE "LoginEvent" (
    "id" TEXT NOT NULL,
    "userId" INTEGER,
    "username" TEXT,
    "agent" TEXT,
    "ip" TEXT,
    "success" BOOLEAN NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "trashKey" TEXT,
    "trashedAt" TIMESTAMPTZ(3),
    "name" TEXT NOT NULL,
    "workshop" BOOLEAN NOT NULL DEFAULT false,
    "presetId" TEXT,
    "config" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "budgetUsd" DECIMAL(18,8),

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StepState" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "paramsExact" TEXT,
    "outputs" JSONB NOT NULL,
    "signature" TEXT,
    "ownSignature" TEXT,
    "invalidated" TEXT[],
    "metadata" JSONB NOT NULL,
    "activeNumber" INTEGER,

    CONSTRAINT "StepState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StepUnit" (
    "stepId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "signature" TEXT,
    "outputs" JSONB NOT NULL,
    "outputsExact" TEXT,
    "generatedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StepUnit_pkey" PRIMARY KEY ("stepId","key")
);

-- CreateTable
CREATE TABLE "StepVersion" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "signature" TEXT,
    "ownSignature" TEXT,
    "params" JSONB NOT NULL,
    "paramsExact" TEXT,
    "outputs" JSONB NOT NULL,
    "summary" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "StepVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StepVersionUnit" (
    "versionId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "signature" TEXT,
    "outputs" JSONB NOT NULL,
    "outputsExact" TEXT,
    "generatedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StepVersionUnit_pkey" PRIMARY KEY ("versionId","key")
);

-- CreateTable
CREATE TABLE "MediaArtifact" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "remoteKey" TEXT,

    CONSTRAINT "MediaArtifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectArtifact" (
    "projectId" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "path" TEXT NOT NULL,

    CONSTRAINT "ProjectArtifact_pkey" PRIMARY KEY ("projectId","path")
);

-- CreateTable
CREATE TABLE "VersionArtifact" (
    "versionId" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "path" TEXT NOT NULL,

    CONSTRAINT "VersionArtifact_pkey" PRIMARY KEY ("versionId","path")
);

-- CreateTable
CREATE TABLE "PresetArtifact" (
    "presetId" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "path" TEXT NOT NULL,

    CONSTRAINT "PresetArtifact_pkey" PRIMARY KEY ("presetId","path")
);

-- CreateTable
CREATE TABLE "Preset" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "data" JSONB NOT NULL,
    "thumbnail" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "trashedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Preset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "studioId" TEXT NOT NULL,
    "values" JSONB NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("studioId")
);

-- CreateTable
CREATE TABLE "Recipe" (
    "studioId" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "tab" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "primary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("studioId","publicId")
);

-- CreateTable
CREATE TABLE "LegacyJournal" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "LegacyJournal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioJournal" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "data" JSONB NOT NULL,

    CONSTRAINT "StudioJournal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportRecord" (
    "source" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "importedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportRecord_pkey" PRIMARY KEY ("source","entity")
);

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "projectId" TEXT,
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
    "usesImage" BOOLEAN NOT NULL DEFAULT false,
    "usesRender" BOOLEAN NOT NULL DEFAULT false,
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
CREATE TABLE "ProviderSecret" (
    "studioId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "ciphertext" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProviderSecret_pkey" PRIMARY KEY ("studioId","provider")
);

-- CreateTable
CREATE TABLE "AssistantChat" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "closedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AssistantChat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantTurn" (
    "chatId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "jobId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "context" JSONB NOT NULL,
    "projectKey" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantTurn_pkey" PRIMARY KEY ("chatId","number")
);

-- CreateTable
CREATE TABLE "AdjustmentRating" (
    "studioId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AdjustmentRating_pkey" PRIMARY KEY ("jobId","step")
);

-- CreateTable
CREATE TABLE "WorkerPresence" (
    "id" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "seenAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WorkerPresence_pkey" PRIMARY KEY ("id")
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

-- CreateTable
CREATE TABLE "Export" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "purgedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Export_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Studio_ownerId_key" ON "Studio"("ownerId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "LoginEvent_createdAt_idx" ON "LoginEvent"("createdAt");

-- CreateIndex
CREATE INDEX "Project_studioId_trashedAt_updatedAt_idx" ON "Project"("studioId", "trashedAt", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Project_studioId_slot_key" ON "Project"("studioId", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "Project_studioId_trashKey_key" ON "Project"("studioId", "trashKey");

-- CreateIndex
CREATE UNIQUE INDEX "StepState_projectId_key_key" ON "StepState"("projectId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "StepState_id_activeNumber_key" ON "StepState"("id", "activeNumber");

-- CreateIndex
CREATE UNIQUE INDEX "StepVersion_stepId_number_key" ON "StepVersion"("stepId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "MediaArtifact_studioId_checksum_key" ON "MediaArtifact"("studioId", "checksum");

-- CreateIndex
CREATE INDEX "Preset_studioId_trashedAt_idx" ON "Preset"("studioId", "trashedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Preset_studioId_publicId_key" ON "Preset"("studioId", "publicId");

-- CreateIndex
CREATE UNIQUE INDEX "LegacyJournal_projectId_kind_position_key" ON "LegacyJournal"("projectId", "kind", "position");

-- CreateIndex
CREATE UNIQUE INDEX "StudioJournal_studioId_kind_position_key" ON "StudioJournal"("studioId", "kind", "position");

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
CREATE UNIQUE INDEX "Job_one_active_project" ON "Job"("projectId") WHERE ("state" IN ('queued', 'running'));

-- CreateIndex
CREATE INDEX "JobOperation_state_idx" ON "JobOperation"("state");

-- CreateIndex
CREATE INDEX "AssistantChat_studioId_closedAt_updatedAt_idx" ON "AssistantChat"("studioId", "closedAt", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantTurn_jobId_key" ON "AssistantTurn"("jobId");

-- CreateIndex
CREATE INDEX "AdjustmentRating_studioId_step_idx" ON "AdjustmentRating"("studioId", "step");

-- CreateIndex
CREATE INDEX "WorkerPresence_seenAt_idx" ON "WorkerPresence"("seenAt");

-- CreateIndex
CREATE UNIQUE INDEX "CostEvent_operationKey_key" ON "CostEvent"("operationKey");

-- CreateIndex
CREATE INDEX "CostEvent_studioId_createdAt_idx" ON "CostEvent"("studioId", "createdAt");

-- CreateIndex
CREATE INDEX "CostEvent_projectId_createdAt_idx" ON "CostEvent"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "Export_purgedAt_expiresAt_idx" ON "Export"("purgedAt", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Export_projectId_version_key" ON "Export"("projectId", "version");

-- AddForeignKey
ALTER TABLE "Studio" ADD CONSTRAINT "Studio_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoginEvent" ADD CONSTRAINT "LoginEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_presetId_fkey" FOREIGN KEY ("presetId") REFERENCES "Preset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepState" ADD CONSTRAINT "StepState_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepState" ADD CONSTRAINT "StepState_id_activeNumber_fkey" FOREIGN KEY ("id", "activeNumber") REFERENCES "StepVersion"("stepId", "number") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "StepUnit" ADD CONSTRAINT "StepUnit_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "StepState"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepVersion" ADD CONSTRAINT "StepVersion_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "StepState"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepVersionUnit" ADD CONSTRAINT "StepVersionUnit_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "StepVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaArtifact" ADD CONSTRAINT "MediaArtifact_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectArtifact" ADD CONSTRAINT "ProjectArtifact_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectArtifact" ADD CONSTRAINT "ProjectArtifact_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "MediaArtifact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VersionArtifact" ADD CONSTRAINT "VersionArtifact_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "StepVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VersionArtifact" ADD CONSTRAINT "VersionArtifact_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "MediaArtifact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PresetArtifact" ADD CONSTRAINT "PresetArtifact_presetId_fkey" FOREIGN KEY ("presetId") REFERENCES "Preset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PresetArtifact" ADD CONSTRAINT "PresetArtifact_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "MediaArtifact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Preset" ADD CONSTRAINT "Preset_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LegacyJournal" ADD CONSTRAINT "LegacyJournal_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioJournal" ADD CONSTRAINT "StudioJournal_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
ALTER TABLE "ProviderSecret" ADD CONSTRAINT "ProviderSecret_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantChat" ADD CONSTRAINT "AssistantChat_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantTurn" ADD CONSTRAINT "AssistantTurn_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "AssistantChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantTurn" ADD CONSTRAINT "AssistantTurn_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdjustmentRating" ADD CONSTRAINT "AdjustmentRating_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdjustmentRating" ADD CONSTRAINT "AdjustmentRating_jobId_step_fkey" FOREIGN KEY ("jobId", "step") REFERENCES "JobObservation"("jobId", "step") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEvent" ADD CONSTRAINT "CostEvent_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEvent" ADD CONSTRAINT "CostEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioTariff" ADD CONSTRAINT "StudioTariff_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Export" ADD CONSTRAINT "Export_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
