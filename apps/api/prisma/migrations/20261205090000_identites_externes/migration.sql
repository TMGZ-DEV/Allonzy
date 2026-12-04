-- Identités externes (T15.1, #122) : un compte Google ou Apple relié à un utilisateur.
CREATE TYPE "FournisseurIdentite" AS ENUM ('GOOGLE', 'APPLE');

CREATE TABLE "IdentiteExterne" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "fournisseur" "FournisseurIdentite" NOT NULL,
    "sujet" VARCHAR(255) NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdentiteExterne_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "IdentiteExterne_utilisateurId_idx" ON "IdentiteExterne"("utilisateurId");
CREATE UNIQUE INDEX "IdentiteExterne_fournisseur_sujet_key" ON "IdentiteExterne"("fournisseur", "sujet");

ALTER TABLE "IdentiteExterne" ADD CONSTRAINT "IdentiteExterne_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;
