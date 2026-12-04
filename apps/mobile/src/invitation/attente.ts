import * as SecureStore from 'expo-secure-store';
import { useEffect, useSyncExternalStore } from 'react';

const CLE = 'allonzy.invitationEnAttente';

/** `undefined` : pas encore lu dans le stockage. */
let valeur: string | null | undefined;
let lecture: Promise<void> | null = null;
const abonnes = new Set<() => void>();

function changer(nouvelle: string | null) {
  valeur = nouvelle;
  for (const abonne of abonnes) abonne();
}

/**
 * Code d'invitation gardé pendant la connexion ou la création du compte, puis la création
 * du profil. Rangé dans le stockage sécurisé (le code ouvre l'accès à un groupe) et suivi
 * en mémoire pour que chaque écran voie aussitôt qu'il a été oublié.
 */
export const invitationEnAttente = {
  async garder(code: string) {
    changer(code);
    await SecureStore.setItemAsync(CLE, code);
  },
  async oublier() {
    changer(null);
    await SecureStore.deleteItemAsync(CLE);
  },
  /** Relit le stockage (démarrage de l'app, tests). */
  charger(): Promise<void> {
    lecture = SecureStore.getItemAsync(CLE)
      .catch(() => null)
      .then((lu) => {
        changer(lu);
      });
    return lecture;
  },
};

function abonner(rappel: () => void) {
  abonnes.add(rappel);
  return () => {
    abonnes.delete(rappel);
  };
}

/** Code en attente ; `undefined` tant que le stockage n'a pas été lu. */
export function useInvitationEnAttente(): string | null | undefined {
  const code = useSyncExternalStore(abonner, () => valeur);
  useEffect(() => {
    if (!lecture) void invitationEnAttente.charger();
  }, []);
  return code;
}
