-- Activités du calendrier commun d'un groupe (T08.1, #43) : titre, jour et heure obligatoires.
-- CreateTable
CREATE TABLE "ActiviteCalendrier" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "auteurId" UUID NOT NULL,
    "titre" VARCHAR(80) NOT NULL,
    "date" DATE NOT NULL,
    "heure" CHAR(5) NOT NULL,
    "lieu" VARCHAR(120),
    "description" VARCHAR(1000),
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActiviteCalendrier_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ActiviteCalendrier_titre_non_vide" CHECK (btrim("titre") <> ''),
    CONSTRAINT "ActiviteCalendrier_heure_format" CHECK ("heure" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

-- CreateIndex
CREATE INDEX "ActiviteCalendrier_groupeId_date_heure_idx" ON "ActiviteCalendrier"("groupeId", "date", "heure");

-- CreateIndex
CREATE INDEX "ActiviteCalendrier_auteurId_idx" ON "ActiviteCalendrier"("auteurId");

-- AddForeignKey
ALTER TABLE "ActiviteCalendrier" ADD CONSTRAINT "ActiviteCalendrier_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiviteCalendrier" ADD CONSTRAINT "ActiviteCalendrier_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
