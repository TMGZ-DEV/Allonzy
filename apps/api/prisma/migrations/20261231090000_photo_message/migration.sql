-- Photo dans la messagerie (T03.5) : un message peut porter une photo de la galerie du groupe.
-- Un message photo peut être sans texte, et la photo effacée (compte supprimé) laisse le message
-- vide : la règle « texte non vide » n'est plus vérifiée que par l'API, à l'envoi.
ALTER TABLE "Message" DROP CONSTRAINT "Message_contenu_non_vide";

-- AlterTable
ALTER TABLE "Message" ADD COLUMN "photoId" UUID;

-- CreateIndex
CREATE INDEX "Message_photoId_idx" ON "Message"("photoId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
