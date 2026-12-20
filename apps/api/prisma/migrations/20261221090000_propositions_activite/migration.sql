-- Propositions d'activité d'un groupe (T05.1, #24) : titre obligatoire, description et lieu facultatifs.
-- CreateTable
CREATE TABLE "PropositionActivite" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "auteurId" UUID NOT NULL,
    "titre" VARCHAR(80) NOT NULL,
    "description" VARCHAR(1000),
    "lieu" VARCHAR(120),
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PropositionActivite_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PropositionActivite_titre_non_vide" CHECK (btrim("titre") <> '')
);

-- CreateIndex
CREATE INDEX "PropositionActivite_groupeId_creeLe_idx" ON "PropositionActivite"("groupeId", "creeLe");

-- CreateIndex
CREATE INDEX "PropositionActivite_auteurId_idx" ON "PropositionActivite"("auteurId");

-- AddForeignKey
ALTER TABLE "PropositionActivite" ADD CONSTRAINT "PropositionActivite_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropositionActivite" ADD CONSTRAINT "PropositionActivite_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
