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

CREATE UNIQUE INDEX "User_username_ascii_fold_key" ON "User" (lower("username" COLLATE "C"));
