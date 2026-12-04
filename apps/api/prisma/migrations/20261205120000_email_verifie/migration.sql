-- E-mail vérifié (T15.3, #124) : condition de la fusion automatique des méthodes de connexion.
ALTER TABLE "Utilisateur" ADD COLUMN "emailVerifieLe" TIMESTAMPTZ(3);

-- Un seul compte de chaque fournisseur par utilisateur ; l'index unique remplace l'index simple.
DROP INDEX "IdentiteExterne_utilisateurId_idx";
CREATE UNIQUE INDEX "IdentiteExterne_utilisateurId_fournisseur_key" ON "IdentiteExterne"("utilisateurId", "fournisseur");

-- Comptes déjà créés par Google ou Apple : leur e-mail a été vérifié par le fournisseur.
UPDATE "Utilisateur" u SET "emailVerifieLe" = u."creeLe"
WHERE u."email" IS NOT NULL AND u."motDePasseHash" IS NULL
  AND EXISTS (SELECT 1 FROM "IdentiteExterne" i WHERE i."utilisateurId" = u."id");
