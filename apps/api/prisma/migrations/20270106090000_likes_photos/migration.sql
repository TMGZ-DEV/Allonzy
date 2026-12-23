-- « J'aime » personnels sur les photos de la galerie (T07.8).
-- CreateTable
CREATE TABLE "Like" (
    "utilisateurId" UUID NOT NULL,
    "photoId" UUID NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Like_pkey" PRIMARY KEY ("utilisateurId","photoId")
);

-- CreateIndex
CREATE INDEX "Like_photoId_idx" ON "Like"("photoId");

-- AddForeignKey
ALTER TABLE "Like" ADD CONSTRAINT "Like_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Like" ADD CONSTRAINT "Like_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
