-- Conditions d'utilisation (T15.8, #130) : dernière version acceptée et date de l'acceptation.
-- AlterTable
ALTER TABLE "Utilisateur" ADD COLUMN     "conditionsAccepteesLe" TIMESTAMPTZ(3),
ADD COLUMN     "conditionsVersion" INTEGER;
