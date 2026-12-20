-- Sondages dans la messagerie (T03.4, #16) : options d'un message-sondage et vote unique par membre.
-- CreateTable
CREATE TABLE "OptionSondage" (
    "id" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "libelle" VARCHAR(100) NOT NULL,
    "position" SMALLINT NOT NULL,

    CONSTRAINT "OptionSondage_libelle_non_vide" CHECK (btrim("libelle") <> ''),

    CONSTRAINT "OptionSondage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoteSondage" (
    "messageId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "optionId" UUID NOT NULL,
    "modifieLe" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VoteSondage_pkey" PRIMARY KEY ("messageId","utilisateurId")
);

-- CreateIndex
CREATE UNIQUE INDEX "OptionSondage_messageId_position_key" ON "OptionSondage"("messageId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "OptionSondage_id_messageId_key" ON "OptionSondage"("id", "messageId");

-- CreateIndex
CREATE INDEX "VoteSondage_optionId_idx" ON "VoteSondage"("optionId");

-- CreateIndex
CREATE INDEX "VoteSondage_utilisateurId_idx" ON "VoteSondage"("utilisateurId");

-- AddForeignKey
ALTER TABLE "OptionSondage" ADD CONSTRAINT "OptionSondage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoteSondage" ADD CONSTRAINT "VoteSondage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoteSondage" ADD CONSTRAINT "VoteSondage_optionId_messageId_fkey" FOREIGN KEY ("optionId", "messageId") REFERENCES "OptionSondage"("id", "messageId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoteSondage" ADD CONSTRAINT "VoteSondage_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

