-- Notifications push (T11.0) : téléphones des utilisateurs et réglage « couper les notifications de ce groupe ».
-- AlterTable
ALTER TABLE "Membre" ADD COLUMN "notificationsCoupees" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AppareilNotification" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "jeton" VARCHAR(200) NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AppareilNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AppareilNotification_jeton_key" ON "AppareilNotification"("jeton");

-- CreateIndex
CREATE INDEX "AppareilNotification_utilisateurId_idx" ON "AppareilNotification"("utilisateurId");

-- AddForeignKey
ALTER TABLE "AppareilNotification" ADD CONSTRAINT "AppareilNotification_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;
