-- Accueil du groupe : mot manuscrit du groupe, et ce que chaque membre a déjà vu (messages, photos).
-- Les membres existants partent de zéro : tout ce qui précède la migration compte comme vu.
-- AlterTable
ALTER TABLE "Groupe" ADD COLUMN "mot" VARCHAR(20);

-- AlterTable
ALTER TABLE "Membre" ADD COLUMN "messagesVusLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "photosVuesLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
