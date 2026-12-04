// shortcut: sur le web (aperçu de développement), expo-secure-store n'existe pas ;
// localStorage n'est pas chiffré, ce qui suffit pour un aperçu réservé au réseau Tailscale.
export const stockage = {
  lire: (cle: string) => Promise.resolve(localStorage.getItem(cle)),
  ecrire: (cle: string, valeur: string) => {
    localStorage.setItem(cle, valeur);
    return Promise.resolve();
  },
  effacer: (cle: string) => {
    localStorage.removeItem(cle);
    return Promise.resolve();
  },
};
