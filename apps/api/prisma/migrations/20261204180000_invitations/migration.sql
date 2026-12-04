-- Liens d'invitation à un groupe (T14.4) : seule l'empreinte SHA-256 du code est stockée.
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "groupeId" UUID NOT NULL,
    "empreinte" CHAR(64) NOT NULL,
    "creeParId" UUID,
    "creeLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expireLe" TIMESTAMPTZ(3) NOT NULL,
    "remplaceLe" TIMESTAMPTZ(3),

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Invitation_expire_apres_creation" CHECK ("expireLe" > "creeLe")
);

CREATE UNIQUE INDEX "Invitation_empreinte_key" ON "Invitation"("empreinte");
CREATE INDEX "Invitation_groupeId_idx" ON "Invitation"("groupeId");
-- Un seul lien actif par groupe, garanti par la base même en cas de régénérations simultanées.
CREATE UNIQUE INDEX "Invitation_un_actif_par_groupe" ON "Invitation"("groupeId") WHERE "remplaceLe" IS NULL;

ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "Groupe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;
