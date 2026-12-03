-- Contraintes ajoutées à la main (Prisma ne les décrit pas dans le schéma).
-- Unicité du pseudo sans casse : pseudoCle est le pseudo en minuscules, sauf pour un compte supprimé (anonymisé).
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_pseudoCle_minuscules" CHECK ("supprimeLe" IS NOT NULL OR "pseudoCle" = lower("pseudo"));
-- Empreinte SHA-256 en hexadécimal minuscule.
ALTER TABLE "JetonRafraichissement" ADD CONSTRAINT "JetonRafraichissement_empreinte_sha256" CHECK ("empreinte" ~ '^[0-9a-f]{64}$');
