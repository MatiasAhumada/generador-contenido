-- CreateTable
CREATE TABLE "Moodboard" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "guide" TEXT NOT NULL DEFAULT '',
    "referenceCount" INTEGER NOT NULL DEFAULT 0,
    "revision" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Moodboard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoodboardEntry" (
    "boardId" TEXT NOT NULL,
    "axis" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "artifactId" TEXT NOT NULL,
    "request" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MoodboardEntry_pkey" PRIMARY KEY ("boardId","axis","origin")
);

-- CreateIndex
CREATE UNIQUE INDEX "Moodboard_studioId_key_key" ON "Moodboard"("studioId", "key");

-- CreateIndex
CREATE INDEX "MoodboardEntry_artifactId_idx" ON "MoodboardEntry"("artifactId");

-- AddForeignKey
ALTER TABLE "Moodboard" ADD CONSTRAINT "Moodboard_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoodboardEntry" ADD CONSTRAINT "MoodboardEntry_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Moodboard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoodboardEntry" ADD CONSTRAINT "MoodboardEntry_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "MediaArtifact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
