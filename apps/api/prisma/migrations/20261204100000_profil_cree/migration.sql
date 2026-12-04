-- Profil créé (T01.1) : null tant que le pseudo est le pseudo provisoire de l'inscription.
ALTER TABLE "Utilisateur" ADD COLUMN "profilCreeLe" TIMESTAMPTZ(3);
