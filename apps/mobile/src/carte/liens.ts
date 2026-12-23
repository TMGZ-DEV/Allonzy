import { nomPays, type Position } from '@allonzy/shared';

export interface LieuAOuvrir {
  lieu: string;
  /** Point choisi sur la carte ; null : le lieu est cherché d'après son texte. */
  position: Position | null;
  /** Pays du voyage : précise un lieu sans point. */
  paysCode?: string;
}

const enTexte = ({ lieu, paysCode }: LieuAOuvrir) =>
  encodeURIComponent(paysCode ? `${lieu}, ${nomPays(paysCode)}` : lieu);
const enDegres = ({ latitude, longitude }: Position) =>
  encodeURIComponent(`${latitude.toFixed(6)},${longitude.toFixed(6)}`);

// Liens universels : ils ouvrent l'application si elle est installée, sinon le navigateur.

export function lienGoogleMaps(l: LieuAOuvrir): string {
  const cible = l.position ? enDegres(l.position) : enTexte(l);
  return `https://www.google.com/maps/search/?api=1&query=${cible}`;
}

export function lienWaze(l: LieuAOuvrir): string {
  return l.position
    ? `https://waze.com/ul?ll=${enDegres(l.position)}&navigate=yes`
    : `https://waze.com/ul?q=${enTexte(l)}`;
}
