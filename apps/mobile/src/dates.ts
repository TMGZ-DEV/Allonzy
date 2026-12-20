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

const MOIS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

/**
 * Période d'un voyage, sans répéter le mois ni l'année communs : « 12 – 19 avr. 2027 »,
 * « 28 mars – 2 avr. 2027 », « 30 déc. 2026 – 2 janv. 2027 ».
 */
export function periodeAffichee(debut: string, fin: string): string {
  const morceaux = (jour: string) => {
    const [annee = '', mois = '', j = ''] = jour.split('-');
    return { annee, mois: MOIS[Number(mois) - 1] ?? mois, jour: String(Number(j)) };
  };
  const d = morceaux(debut);
  const f = morceaux(fin);
  const finTexte = `${f.jour} ${f.mois} ${f.annee}`;
  if (debut === fin) return finTexte;
  if (d.annee !== f.annee) return `${d.jour} ${d.mois} ${d.annee} – ${finTexte}`;
  if (d.mois !== f.mois) return `${d.jour} ${d.mois} – ${finTexte}`;
  return `${d.jour} – ${finTexte}`;
}

/** Jour local de l'appareil (pas le jour UTC) au format AAAA-MM-JJ, comme l'API. */
export function aujourdhui(maintenant = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${String(maintenant.getFullYear())}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
}

/** Jour local de l'appareil (pas le jour UTC) au format JJ/MM/AAAA. */
export function aujourdhuiAffiche(maintenant = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(maintenant.getDate())}/${deux(maintenant.getMonth() + 1)}/${String(maintenant.getFullYear())}`;
}

/**
 * Horodatage d'un message (instant ISO UTC) dans l'heure locale de l'appareil : « 18:02 » le jour
 * même, « 13 avr. 18:02 » un autre jour de l'année, « 13 avr. 2026 18:02 » une autre année.
 */
export function horodatageAffiche(instant: string, maintenant = new Date()): string {
  const date = new Date(instant);
  const deux = (n: number) => String(n).padStart(2, '0');
  const heure = `${deux(date.getHours())}:${deux(date.getMinutes())}`;
  if (aujourdhui(date) === aujourdhui(maintenant)) return heure;
  const jour = `${String(date.getDate())} ${MOIS[date.getMonth()] ?? ''}`;
  if (date.getFullYear() === maintenant.getFullYear()) return `${jour} ${heure}`;
  return `${jour} ${String(date.getFullYear())} ${heure}`;
}

/**
 * Date d'ajout d'une photo (T07.2), toujours avec le jour : « Ajoutée aujourd'hui à 18:02 », sinon
 * « Ajoutée le 13 avr. à 18:02 » (année ajoutée si ce n'est pas l'année en cours).
 */
export function dateAjoutAffichee(instant: string, maintenant = new Date()): string {
  const date = new Date(instant);
  const deux = (n: number) => String(n).padStart(2, '0');
  const heure = `${deux(date.getHours())}:${deux(date.getMinutes())}`;
  if (aujourdhui(date) === aujourdhui(maintenant)) return `Ajoutée aujourd’hui à ${heure}`;
  const annee =
    date.getFullYear() === maintenant.getFullYear() ? '' : ` ${String(date.getFullYear())}`;
  return `Ajoutée le ${String(date.getDate())} ${MOIS[date.getMonth()] ?? ''}${annee} à ${heure}`;
}

/** « 9:30 », « 09:30 » ou « 9h30 » → « 09:30 » ; null si ce n'est pas une heure de la journée. */
export function versHeure(saisie: string): string | null {
  const morceaux = /^(\d{1,2})\s*[:hH]\s*(\d{2})$/.exec(saisie.trim());
  if (!morceaux) return null;
  const [, heures = '', minutes = ''] = morceaux;
  if (Number(heures) > 23 || Number(minutes) > 59) return null;
  return `${heures.padStart(2, '0')}:${minutes}`;
}

const JOURS_SEMAINE = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'] as const;

/** En-tête d'un jour du calendrier : « 2027-04-03 » → « sam. 3 avr. 2027 ». */
export function jourCalendrier(jour: string): string {
  const [annee = 0, mois = 0, j = 0] = jour.split('-').map(Number);
  // Jour de la semaine calculé en UTC : le fuseau de l'appareil ne décale pas le jour.
  const semaine = JOURS_SEMAINE[new Date(Date.UTC(annee, mois - 1, j)).getUTCDay()] ?? '';
  return `${semaine} ${String(j)} ${MOIS[mois - 1] ?? ''} ${String(annee)}`;
}
