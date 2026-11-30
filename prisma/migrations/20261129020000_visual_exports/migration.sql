ALTER TABLE "MediaArtifact" ADD COLUMN "remoteKey" TEXT;

ALTER TABLE "Job" ADD COLUMN "usesImage" BOOLEAN NOT NULL DEFAULT false,
                  ADD COLUMN "usesRender" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "Export" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "purgedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Export_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Export_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Export_projectId_version_key" ON "Export"("projectId", "version");
CREATE INDEX "Export_purgedAt_expiresAt_idx" ON "Export"("purgedAt", "expiresAt");
