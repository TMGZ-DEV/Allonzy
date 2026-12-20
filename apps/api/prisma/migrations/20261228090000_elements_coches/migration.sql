-- Cocher un élément de liste (T06.5, #61) : état « fait » et membre qui l'a coché.
-- AlterTable
ALTER TABLE "ElementListe" ADD COLUMN     "fait" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "faitParId" UUID;

-- Un élément non coché n'a personne qui l'a coché.
ALTER TABLE "ElementListe" ADD CONSTRAINT "ElementListe_faitPar_si_fait" CHECK ("fait" OR "faitParId" IS NULL);

-- CreateIndex
CREATE INDEX "ElementListe_faitParId_idx" ON "ElementListe"("faitParId");

-- AddForeignKey
ALTER TABLE "ElementListe" ADD CONSTRAINT "ElementListe_faitParId_fkey" FOREIGN KEY ("faitParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;
