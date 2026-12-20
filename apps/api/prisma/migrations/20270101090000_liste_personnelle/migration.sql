-- Liste personnelle (T06.4) : éléments propres à un utilisateur, visibles et modifiables par lui seul.
-- CreateTable
CREATE TABLE "ElementPersonnel" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "libelle" VARCHAR(120) NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fait" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ElementPersonnel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ElementPersonnel_utilisateurId_creeLe_idx" ON "ElementPersonnel"("utilisateurId", "creeLe");

-- AddForeignKey
ALTER TABLE "ElementPersonnel" ADD CONSTRAINT "ElementPersonnel_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

