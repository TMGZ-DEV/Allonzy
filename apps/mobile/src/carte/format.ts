/** « 850 m », « 12,3 km » ou « 245 km » : distance d'un trajet (T10.2). */
export function formaterDistance(metres: number): string {
  const arrondiM = Math.round(metres / 10) * 10;
  if (arrondiM < 1000) return `${String(arrondiM)} m`;
  const dixiemes = Math.round(metres / 100);
  if (dixiemes < 1000) return `${(dixiemes / 10).toFixed(1).replace('.', ',')} km`;
  return `${String(Math.round(metres / 1000))} km`;
}

/** « 1 min », « 25 min » ou « 2 h 05 » : durée estimée d'un trajet (T10.2). */
export function formaterDuree(secondes: number): string {
  const minutes = Math.max(1, Math.round(secondes / 60));
  if (minutes < 60) return `${String(minutes)} min`;
  const reste = minutes % 60;
  return `${String(Math.floor(minutes / 60))} h ${String(reste).padStart(2, '0')}`;
}
