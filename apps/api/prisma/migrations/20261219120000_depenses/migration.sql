-- Dépenses d'un groupe et parts de leurs participants (T04.1, #19). Montants en centimes.
-- CreateTable
CREATE TABLE "Depense" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "titre" VARCHAR(60) NOT NULL,
    "montantCentimes" INTEGER NOT NULL,
    "devise" CHAR(3) NOT NULL,
    "date" DATE NOT NULL,
    "payeurId" UUID NOT NULL,
    "creeParId" UUID,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Depense_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Depense_montant_positif" CHECK ("montantCentimes" > 0),
    CONSTRAINT "Depense_devise_format" CHECK ("devise" ~ '^[A-Z]{3}$'),
    CONSTRAINT "Depense_titre_non_vide" CHECK (btrim("titre") <> '')
);

-- CreateTable
CREATE TABLE "Participation" (
    "id" UUID NOT NULL,
    "depenseId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "partCentimes" INTEGER NOT NULL,

    CONSTRAINT "Participation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Participation_part_positive" CHECK ("partCentimes" >= 0)
);

-- CreateIndex
CREATE INDEX "Depense_groupeId_date_idx" ON "Depense"("groupeId", "date");

-- CreateIndex
CREATE INDEX "Participation_utilisateurId_idx" ON "Participation"("utilisateurId");

-- CreateIndex
CREATE UNIQUE INDEX "Participation_depenseId_utilisateurId_key" ON "Participation"("depenseId", "utilisateurId");

-- AddForeignKey
ALTER TABLE "Depense" ADD CONSTRAINT "Depense_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Depense" ADD CONSTRAINT "Depense_payeurId_fkey" FOREIGN KEY ("payeurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Depense" ADD CONSTRAINT "Depense_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Participation" ADD CONSTRAINT "Participation_depenseId_fkey" FOREIGN KEY ("depenseId") REFERENCES "Depense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Participation" ADD CONSTRAINT "Participation_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

