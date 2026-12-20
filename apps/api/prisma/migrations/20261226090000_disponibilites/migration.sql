-- Disponibilités des membres d'un groupe (T09.1, #46) : un jour ou une plage de jours, bornes incluses.
-- CreateTable
CREATE TABLE "Disponibilite" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "debut" DATE NOT NULL,
    "fin" DATE NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Disponibilite_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Disponibilite_fin_apres_debut" CHECK ("fin" >= "debut")
);

-- CreateIndex
CREATE INDEX "Disponibilite_groupeId_debut_idx" ON "Disponibilite"("groupeId", "debut");

-- CreateIndex
CREATE INDEX "Disponibilite_utilisateurId_idx" ON "Disponibilite"("utilisateurId");

-- AddForeignKey
ALTER TABLE "Disponibilite" ADD CONSTRAINT "Disponibilite_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Disponibilite" ADD CONSTRAINT "Disponibilite_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
