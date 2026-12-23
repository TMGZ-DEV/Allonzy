-- Point choisi sur la carte pour le lieu d'une proposition ou d'une activité (US21). Les lieux déjà
-- saisis n'en ont pas : ils restent géocodés d'après leur texte.
-- AlterTable
ALTER TABLE "ActiviteCalendrier" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "PropositionActivite" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;
