-- Liste commune d'un groupe (T06.3, #30) : une seule par groupe, créée à sa première lecture.
-- CreateTable
CREATE TABLE "ListeCommune" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListeCommune_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ListeCommune_groupeId_key" ON "ListeCommune"("groupeId");

-- AddForeignKey
ALTER TABLE "ListeCommune" ADD CONSTRAINT "ListeCommune_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
