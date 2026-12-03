-- CreateEnum
CREATE TYPE "RoleMembre" AS ENUM ('ADMIN', 'MEMBRE');

-- CreateTable
CREATE TABLE "Utilisateur" (
    "id" UUID NOT NULL,
    "email" TEXT,
    "motDePasseHash" TEXT,
    "pseudo" VARCHAR(30) NOT NULL,
    "pseudoCle" VARCHAR(30) NOT NULL,
    "prenom" VARCHAR(50),
    "bio" VARCHAR(160),
    "photoCle" TEXT,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMPTZ(3) NOT NULL,
    "supprimeLe" TIMESTAMPTZ(3),

    CONSTRAINT "Utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Groupe" (
    "id" UUID NOT NULL,
    "nom" VARCHAR(50) NOT NULL,
    "paysCode" CHAR(2) NOT NULL,
    "ville" VARCHAR(100),
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "devise" CHAR(3) NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Groupe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membre" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "role" "RoleMembre" NOT NULL DEFAULT 'MEMBRE',
    "rejointLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "partiLe" TIMESTAMPTZ(3),

    CONSTRAINT "Membre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JetonRafraichissement" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "empreinte" CHAR(64) NOT NULL,
    "familleId" UUID NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expireLe" TIMESTAMPTZ(3) NOT NULL,
    "revoqueLe" TIMESTAMPTZ(3),

    CONSTRAINT "JetonRafraichissement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Utilisateur_email_key" ON "Utilisateur"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Utilisateur_pseudoCle_key" ON "Utilisateur"("pseudoCle");

-- CreateIndex
CREATE INDEX "Membre_utilisateurId_idx" ON "Membre"("utilisateurId");

-- CreateIndex
CREATE UNIQUE INDEX "Membre_groupeId_utilisateurId_key" ON "Membre"("groupeId", "utilisateurId");

-- CreateIndex
CREATE UNIQUE INDEX "JetonRafraichissement_empreinte_key" ON "JetonRafraichissement"("empreinte");

-- CreateIndex
CREATE INDEX "JetonRafraichissement_utilisateurId_idx" ON "JetonRafraichissement"("utilisateurId");

-- CreateIndex
CREATE INDEX "JetonRafraichissement_familleId_idx" ON "JetonRafraichissement"("familleId");

-- AddForeignKey
ALTER TABLE "Membre" ADD CONSTRAINT "Membre_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membre" ADD CONSTRAINT "Membre_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JetonRafraichissement" ADD CONSTRAINT "JetonRafraichissement_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Contraintes ajoutées à la main (Prisma ne les décrit pas dans le schéma) :
-- formats ISO et cohérence des dates, garanties même si une route oublie de valider.
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_email_minuscules" CHECK ("email" = lower("email"));
ALTER TABLE "Groupe" ADD CONSTRAINT "Groupe_paysCode_iso3166" CHECK ("paysCode" ~ '^[A-Z]{2}$');
ALTER TABLE "Groupe" ADD CONSTRAINT "Groupe_devise_iso4217" CHECK ("devise" ~ '^[A-Z]{3}$');
ALTER TABLE "Groupe" ADD CONSTRAINT "Groupe_dates_ordonnees" CHECK ("dateFin" >= "dateDebut");
ALTER TABLE "Membre" ADD CONSTRAINT "Membre_depart_apres_arrivee" CHECK ("partiLe" IS NULL OR "partiLe" >= "rejointLe");

-- Un seul administrateur actif par groupe.
CREATE UNIQUE INDEX "Membre_un_admin_actif" ON "Membre"("groupeId") WHERE "role" = 'ADMIN' AND "partiLe" IS NULL;
