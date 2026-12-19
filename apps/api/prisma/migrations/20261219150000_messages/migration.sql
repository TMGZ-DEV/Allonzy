-- Messagerie de groupe (T03.1, #13) : un message texte de 1 à 2 000 caractères.
-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "auteurId" UUID NOT NULL,
    "contenu" VARCHAR(2000) NOT NULL,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Message_contenu_non_vide" CHECK (btrim("contenu") <> '')
);

-- CreateIndex
CREATE INDEX "Message_groupeId_creeLe_idx" ON "Message"("groupeId", "creeLe");

-- CreateIndex
CREATE INDEX "Message_auteurId_idx" ON "Message"("auteurId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
