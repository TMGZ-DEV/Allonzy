// API d'authentification simulée en mémoire pour les tests (aucun appel réseau).
import { jest } from '@jest/globals';

interface Corps {
  email?: string;
  motDePasse?: string;
  jetonRafraichissement?: string;
}

export interface ApiSimulee {
  fetch: jest.Mock<typeof fetch>;
  comptes: Map<string, string>;
  /** Jetons de rafraîchissement encore valides. */
  jetonsValides: Set<string>;
  /** Jetons d'accès acceptés par /auth/moi. */
  accesValides: Set<string>;
  appels: () => string[];
}

function reponse(status: number, corps?: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(corps),
  } as Response;
}

const erreur = (status: number, code: string, message: string) =>
  reponse(status, { erreur: { code, message, idRequete: 'test' } });

export function simulerApi(): ApiSimulee {
  const comptes = new Map<string, string>();
  const jetonsValides = new Set<string>();
  const accesValides = new Set<string>();
  let n = 0;

  function emettre() {
    n += 1;
    const jetons = {
      jetonAcces: `acces-${String(n)}`,
      jetonRafraichissement: `rafraichissement-${String(n)}`,
      expireDans: 900,
    };
    jetonsValides.add(jetons.jetonRafraichissement);
    accesValides.add(jetons.jetonAcces);
    return jetons;
  }

  const fetchSimule = jest.fn<typeof fetch>((entree, init) => {
    const chemin = (entree as string).replace(/^.*\/api\/v1/, '');
    const corps = (init?.body ? JSON.parse(init.body as string) : {}) as Corps;
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
    switch (chemin) {
      case '/auth/inscription':
        if (corps.email && !comptes.has(corps.email)) {
          comptes.set(corps.email, corps.motDePasse ?? '');
        }
        return Promise.resolve(reponse(202, { message: 'ok' }));
      case '/auth/connexion':
        if (corps.email && comptes.get(corps.email) === corps.motDePasse) {
          return Promise.resolve(reponse(200, emettre()));
        }
        return Promise.resolve(
          erreur(401, 'IDENTIFIANTS_INVALIDES', 'E-mail ou mot de passe incorrect.'),
        );
      case '/auth/rafraichir':
        if (corps.jetonRafraichissement && jetonsValides.delete(corps.jetonRafraichissement)) {
          return Promise.resolve(reponse(200, emettre()));
        }
        return Promise.resolve(erreur(401, 'SESSION_INVALIDE', 'Session expirée.'));
      case '/auth/deconnexion':
        jetonsValides.delete(corps.jetonRafraichissement ?? '');
        return Promise.resolve(reponse(204));
      case '/auth/moi':
        if (accesValides.has(auth.replace('Bearer ', ''))) {
          return Promise.resolve(reponse(200, { id: 'u1', email: 'a@b.fr', pseudo: 'voyageur' }));
        }
        return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
      default:
        return Promise.resolve(erreur(404, 'NON_TROUVE', 'Ressource introuvable.'));
    }
  });

  return {
    fetch: fetchSimule,
    comptes,
    jetonsValides,
    accesValides,
    appels: () => fetchSimule.mock.calls.map(([e]) => (e as string).replace(/^.*\/api\/v1/, '')),
  };
}

/** Stockage en mémoire, à la place du trousseau. */
export function stockageMemoire(initial: string | null = null) {
  let valeur = initial;
  return {
    lire: () => Promise.resolve(valeur),
    ecrire: (jeton: string) => {
      valeur = jeton;
      return Promise.resolve();
    },
    effacer: () => {
      valeur = null;
      return Promise.resolve();
    },
    get valeur() {
      return valeur;
    },
  };
}
