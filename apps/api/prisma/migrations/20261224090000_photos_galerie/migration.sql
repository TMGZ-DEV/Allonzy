-- Photos de la galerie d'un groupe (T07.1, #33) : supprimées avec leur groupe ou le compte de l'auteur.
-- CreateTable
CREATE TABLE "Photo" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "auteurId" UUID NOT NULL,
    "cle" VARCHAR(200) NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "taille" INTEGER NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Photo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Photo_cle_key" ON "Photo"("cle");

-- CreateIndex
CREATE INDEX "Photo_groupeId_creeLe_idx" ON "Photo"("groupeId", "creeLe");

-- CreateIndex
CREATE INDEX "Photo_auteurId_idx" ON "Photo"("auteurId");

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Photo" ADD CONSTRAINT "Photo_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
