-- Remboursements effectués (T04.7, #60) : transferts entre deux membres, comptés dans les soldes.
-- CreateTable
CREATE TABLE "Remboursement" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "deId" UUID NOT NULL,
    "aId" UUID NOT NULL,
    "montantCentimes" INTEGER NOT NULL,
    "devise" CHAR(3) NOT NULL,
    "creeParId" UUID,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Remboursement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Remboursement_montant_positif" CHECK ("montantCentimes" > 0),
    CONSTRAINT "Remboursement_personnes_distinctes" CHECK ("deId" <> "aId")
);

-- CreateIndex
CREATE INDEX "Remboursement_groupeId_idx" ON "Remboursement"("groupeId");

-- CreateIndex
CREATE INDEX "Remboursement_deId_idx" ON "Remboursement"("deId");

-- CreateIndex
CREATE INDEX "Remboursement_aId_idx" ON "Remboursement"("aId");

-- AddForeignKey
ALTER TABLE "Remboursement" ADD CONSTRAINT "Remboursement_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remboursement" ADD CONSTRAINT "Remboursement_deId_fkey" FOREIGN KEY ("deId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remboursement" ADD CONSTRAINT "Remboursement_aId_fkey" FOREIGN KEY ("aId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remboursement" ADD CONSTRAINT "Remboursement_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;
