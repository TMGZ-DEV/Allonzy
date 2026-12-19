// Jours sans heure (AAAA-MM-JJ, comme l'API) et leur saisie à la française (JJ/MM/AAAA).

/** « 1/4/2027 » ou « 01/04/2027 » → « 2027-04-01 » ; null si la forme n'est pas JJ/MM/AAAA. */
export function versJour(saisie: string): string | null {
  const morceaux = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(saisie.trim());
  if (!morceaux) return null;
  const [, jour = '', mois = '', annee = ''] = morceaux;
  return `${annee}-${mois.padStart(2, '0')}-${jour.padStart(2, '0')}`;
}

/** « 2027-04-01 » → « 01/04/2027 ». */
export function jourAffiche(jour: string): string {
  const [annee = '', mois = '', j = ''] = jour.split('-');
  return `${j}/${mois}/${annee}`;
}

/** Jour local de l'appareil (pas le jour UTC) au format JJ/MM/AAAA. */
export function aujourdhuiAffiche(maintenant = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(maintenant.getDate())}/${deux(maintenant.getMonth() + 1)}/${String(maintenant.getFullYear())}`;
}
