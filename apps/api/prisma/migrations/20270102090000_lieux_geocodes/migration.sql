-- Cache du géocodage des lieux d'activité (T10.1) : une ligne par pays et lieu normalisé.
-- CreateTable
CREATE TABLE "LieuGeocode" (
    "cle" VARCHAR(300) NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "resoluLe" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LieuGeocode_pkey" PRIMARY KEY ("cle")
);
