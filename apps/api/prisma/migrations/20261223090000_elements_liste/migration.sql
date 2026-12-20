-- Éléments de la liste commune (T06.1, #28) : libellé obligatoire, supprimés avec leur liste.
-- CreateTable
CREATE TABLE "ElementListe" (
    "id" UUID NOT NULL,
    "listeId" UUID NOT NULL,
    "libelle" VARCHAR(120) NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ElementListe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ElementListe_listeId_creeLe_idx" ON "ElementListe"("listeId", "creeLe");

-- AddForeignKey
ALTER TABLE "ElementListe" ADD CONSTRAINT "ElementListe_listeId_fkey" FOREIGN KEY ("listeId") REFERENCES "ListeCommune"("id") ON DELETE CASCADE ON UPDATE CASCADE;
