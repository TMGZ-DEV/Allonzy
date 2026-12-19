-- Liens envoyés par e-mail (T15.6, #127) : vérification de l'adresse et mot de passe oublié.
CREATE TYPE "ObjetJetonEmail" AS ENUM ('VERIFICATION_EMAIL', 'REINITIALISATION_MOT_DE_PASSE');

-- Jetons d'accès émis avant cet instant refusés (réinitialisation du mot de passe).
ALTER TABLE "Utilisateur" ADD COLUMN "sessionsDepuis" TIMESTAMPTZ(3);

CREATE TABLE "JetonEmail" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "objet" "ObjetJetonEmail" NOT NULL,
    "empreinte" CHAR(64) NOT NULL,
    "email" TEXT NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expireLe" TIMESTAMPTZ(3) NOT NULL,
    "utiliseLe" TIMESTAMPTZ(3),

    CONSTRAINT "JetonEmail_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "JetonEmail_empreinte_format" CHECK ("empreinte" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "JetonEmail_expire_apres_creation" CHECK ("expireLe" > "creeLe")
);

CREATE UNIQUE INDEX "JetonEmail_empreinte_key" ON "JetonEmail"("empreinte");
CREATE INDEX "JetonEmail_utilisateurId_idx" ON "JetonEmail"("utilisateurId");

ALTER TABLE "JetonEmail" ADD CONSTRAINT "JetonEmail_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;
