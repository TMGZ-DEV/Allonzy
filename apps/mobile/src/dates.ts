// Jours sans heure (AAAA-MM-JJ, comme l'API), leur affichage et leur saisie à la française.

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

/** Mois tel que saisi, sans point ni accent : « avr. », « Avril » → « avril » ou son début. */
const simplifierMois = (mois: string) =>
  mois
    .normalize('NFD')
    .replace(/[\p{M}.]/gu, '')
    .toLowerCase();

const MOIS_ENTIERS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

/**
 * « 1/4/2027 », « 01/04/2027 » ou « 1 avr. 2027 » → « 2027-04-01 » ; null si la forme n'est ni
 * JJ/MM/AAAA, ni un jour, un mois en lettres et une année.
 */
export function versJour(saisie: string): string | null {
  const chiffres = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(saisie.trim());
  if (chiffres) {
    const [, jour = '', mois = '', annee = ''] = chiffres;
    return `${annee}-${mois.padStart(2, '0')}-${jour.padStart(2, '0')}`;
  }
  const lettres = /^(\d{1,2})(?:er)?\s+(\p{L}{3,}\.?)\s+(\d{4})$/u.exec(saisie.trim());
  if (!lettres) return null;
  const [, jour = '', mois = '', annee = ''] = lettres;
  // « jui » vaudrait juin comme juillet : un début de mois ambigu est refusé.
  const debut = simplifierMois(mois);
  const possibles = MOIS_ENTIERS.filter((m) => simplifierMois(m).startsWith(debut));
  const [trouve] = possibles;
  if (!trouve || possibles.length > 1) return null;
  const rang = MOIS_ENTIERS.indexOf(trouve) + 1;
  return `${annee}-${String(rang).padStart(2, '0')}-${jour.padStart(2, '0')}`;
}

/** Longueur au plus d'une date saisie : « 14 septembre 2027 ». */
export const DATE_SAISIE_MAX = 17;

/** « 2027-04-14 » → « 14 avr. ». */
export function jourCourt(jour: string): string {
  const [, mois = 0, j = 0] = jour.split('-').map(Number);
  return `${String(j)} ${MOIS[mois - 1] ?? ''}`;
}

/** « 2027-03-28 » → « 28 mars 2027 », que `versJour` sait relire. */
export function jourLong(jour: string): string {
  return `${jourCourt(jour)} ${jour.slice(0, 4)}`;
}

/** Mois d'un voyage terminé : « 2026-08-03 » → « Août 2026 ». */
export function moisAffiche(jour: string): string {
  const [annee = 0, mois = 0] = jour.split('-').map(Number);
  const nom = MOIS_ENTIERS[mois - 1] ?? '';
  return `${nom.charAt(0).toLocaleUpperCase('fr-FR')}${nom.slice(1)} ${String(annee)}`;
}

/** Jour local d'un instant ISO UTC : « 14 avr. 2027 ». */
export function jourInstant(instant: string): string {
  return jourLong(aujourdhui(new Date(instant)));
}

/** Jour et heure locaux d'un instant ISO UTC : « 14 avr. 2027 à 18:02 ». */
export function instantComplet(instant: string): string {
  const date = new Date(instant);
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${jourInstant(instant)} à ${deux(date.getHours())}:${deux(date.getMinutes())}`;
}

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

/** « 9:30 », « 09:30 » ou « 9h30 » → « 09:30 » ; null si ce n'est pas une heure de la journée. */
export function versHeure(saisie: string): string | null {
  const morceaux = /^(\d{1,2})\s*[:hH]\s*(\d{2})$/.exec(saisie.trim());
  if (!morceaux) return null;
  const [, heures = '', minutes = ''] = morceaux;
  if (Number(heures) > 23 || Number(minutes) > 59) return null;
  return `${heures.padStart(2, '0')}:${minutes}`;
}

const JOURS_SEMAINE = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'] as const;

/** Jour de la semaine : « 2027-04-14 » → « mer. ». */
export function jourSemaine(jour: string): string {
  const [annee = 0, mois = 0, j = 0] = jour.split('-').map(Number);
  // Calculé en UTC : le fuseau de l'appareil ne décale pas le jour.
  return JOURS_SEMAINE[new Date(Date.UTC(annee, mois - 1, j)).getUTCDay()] ?? '';
}

/** Jour d'une activité : « 2027-04-14 » → « mer. 14 avr. ». */
export function jourCalendrier(jour: string): string {
  return `${jourSemaine(jour)} ${jourCourt(jour)}`;
}
