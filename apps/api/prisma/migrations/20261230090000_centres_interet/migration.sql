-- Centres d'intérêts du profil (T01.3) : clés de la liste fixe de @allonzy/shared.
ALTER TABLE "Utilisateur" ADD COLUMN "centresInteret" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
