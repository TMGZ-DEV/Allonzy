// shortcut: sur le web (aperçu de développement réservé au tailnet), expo-secure-store n'existe pas ;
// localStorage n'est pas chiffré : l'aperçu web ne doit jamais servir en production.
// localStorage peut être bloqué (navigation privée, iframe) : on retombe alors sur « rien de gardé ».
export const stockage = {
  lire: (cle: string) => {
    try {
      return Promise.resolve(localStorage.getItem(cle));
    } catch {
      return Promise.resolve(null);
    }
  },
  ecrire: (cle: string, valeur: string) => {
    try {
      localStorage.setItem(cle, valeur);
    } catch {
      // stockage bloqué : la session ne survivra pas au rechargement
    }
    return Promise.resolve();
  },
  effacer: (cle: string) => {
    try {
      localStorage.removeItem(cle);
    } catch {
      // stockage bloqué : rien à effacer
    }
    return Promise.resolve();
  },
};
