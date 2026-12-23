import type { Position } from '@allonzy/shared';

/** Colonnes d'une proposition ou d'une activité où est rangé le point choisi sur la carte (US21). */
interface ColonnesPosition {
  latitude: number | null;
  longitude: number | null;
}

export function versPosition({ latitude, longitude }: ColonnesPosition): Position | null {
  return latitude !== null && longitude !== null ? { latitude, longitude } : null;
}

export function versColonnes(position: Position | null): ColonnesPosition {
  return { latitude: position?.latitude ?? null, longitude: position?.longitude ?? null };
}
