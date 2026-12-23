// API d'authentification simulée en mémoire pour les tests (aucun appel réseau).
import {
  type AccueilGroupe,
  type CreationDepense,
  type CarteGroupe,
  type TrajetsGroupe,
  type Activite,
  type AjoutDisponibilite,
  type Disponibilite,
  type CreationActivite,
  type CreationProposition,
  type Depense,
  type ElementListe,
  type ElementPersonnel,
  type PhotoGalerie,
  type AjoutPhotoGalerie,
  type Groupe,
  type LieuTrouve,
  type MembreGroupe,
  type Message,
  type MotGroupe,
  calculerSoldes,
  CODE_CONDITIONS_PERIMEES,
  CONDITIONS_UTILISATION,
  calculerVirements,
  type ListeRemboursements,
  type ListeSoldes,
  type NouveauRemboursement,
  MESSAGES_PAR_PAGE,
  meilleursCreneaux,
  ordonnerElements,
  partsEgales,
  type Profil,
  type Proposition,
  type VuGroupe,
} from '@allonzy/shared';
import { jest } from '@jest/globals';

interface Corps extends Partial<Profil> {
  email?: string;
  motDePasse?: string;
  jetonRafraichissement?: string;
  jetonAppareil?: string;
  jeton?: string;
  coupees?: boolean;
  jetonIdentite?: string;
  apple?: unknown;
  sansRevocationApple?: true;
  version?: number;
}

/** Identifiant de l'utilisateur simulé (un UUID, comme ceux de l'API). */
export const ID_MOI = '00000000-0000-4000-8000-000000000001';

export interface ApiSimulee {
  fetch: jest.Mock<typeof fetch>;
  comptes: Map<string, string>;
  /** Jetons de rafraîchissement encore valides. */
  jetonsValides: Set<string>;
  /** Jetons d'accès acceptés par /auth/moi. */
  accesValides: Set<string>;
  appels: () => string[];
  /** Jetons push enregistrés (T11.0) ; la déconnexion retire celui qu'elle reçoit. */
  appareils: Set<string>;
  /** Groupes dont le membre connecté a coupé les notifications (T11.0). */
  notificationsCoupees: Set<string>;
  /**
   * Profil du dernier compte connu (un seul utilisateur simulé à la fois) : celui du compte
   * de départ, null juste après l'inscription d'un nouveau compte.
   */
  profil: Profil | null;
  /** Pseudos déjà pris par d'autres (en minuscules). */
  pseudosPris: Set<string>;
  /** Comptes supprimés par DELETE /profil (nombre d'appels réussis). */
  comptesSupprimes: number;
  /** DELETE /profil répond par une erreur serveur. */
  suppressionEnPanne: boolean;
  /** PUT /profil/centres-interet répond par une erreur serveur. */
  centresEnPanne: boolean;
  /** Compte relié à Apple : DELETE /profil sans `apple` ni `sansRevocationApple` répond 409. */
  compteApple: boolean;
  /** Corps reçus par DELETE /profil (y compris refusés). */
  corpsSuppression: unknown[];
  /** Codes d'invitation : groupe rejoint, ou erreur renvoyée (statut, code, message). */
  invitations: Map<string, { groupeId: string } | [number, string, string]>;
  /**
   * Groupes créés par POST /groupes (le corps reçu, tel quel, avec l'id attribué), renvoyés par
   * GET /groupes ; un test peut en ajouter directement (avec un rôle).
   */
  groupes: Record<string, unknown>[];
  /** Pseudos (minuscules) des comptes qu'un administrateur peut ajouter à un groupe. */
  pseudosExistants: Set<string>;
  /** Ajouts reçus par POST /groupes/:id/membres : [groupeId, pseudo]. */
  membresAjoutes: [string, string][];
  /** Membres renvoyés par GET /groupes/:id/membres ; groupe absent : accès refusé (403). */
  membres: Map<string, MembreGroupe[]>;
  /** Résumés imposés à GET /groupes/:id/accueil ; sinon : aucun mot, tout vu, photos comptées. */
  accueils: Map<string, AccueilGroupe>;
  /** Corps reçus par PUT /groupes/:id/vu : [groupeId, quoi]. */
  vusRecus: [string, VuGroupe['quoi']][];
  /** Mots reçus par PUT /groupes/:id/mot : [groupeId, mot]. */
  motsRecus: [string, string][];
  /** Dépenses des groupes (la plus récente d'abord), réservées aux groupes de `membres`. */
  depenses: Map<string, Depense[]>;
  /** Corps reçus par POST /groupes/:id/depenses : [groupeId, corps]. */
  depensesRecues: [string, CreationDepense][];
  /** Corps reçus par PUT /groupes/:id/depenses/:depenseId : [depenseId, corps]. */
  modificationsRecues: [string, CreationDepense][];
  /** Dépenses supprimées par DELETE /groupes/:id/depenses/:depenseId. */
  suppressions: string[];
  /** Soldes imposés (membres partis…) ; sinon calculés depuis `membres` et `depenses`. */
  soldes: Map<string, ListeSoldes>;
  /** Corps reçus par POST /groupes/:id/remboursements : [groupeId, corps], comptés dans les soldes. */
  remboursementsRecus: [string, NouveauRemboursement][];
  /** POST /groupes/:id/remboursements répond 409 (déjà marqué par l'autre personne…). */
  remboursementRefuse: boolean;
  /** Retraits reçus par DELETE /groupes/:id/membres/:utilisateurId : [groupeId, utilisateurId]. */
  membresRetires: [string, string][];
  /** Transferts reçus par POST /groupes/:id/admin : [groupeId, nouvel administrateur]. */
  transfertsAdmin: [string, string][];
  /** Départs reçus par POST /groupes/:id/quitter (id du groupe). */
  departs: string[];
  /** Liens créés par POST /groupes/:id/invitation (id du groupe, dans l'ordre). */
  liensCrees: string[];
  /** L'utilisateur simulé n'est pas administrateur : invitations et ajouts refusés (403). */
  pasAdmin: boolean;
  /** Messages de chaque groupe, du plus ancien au plus récent. */
  messages: Map<string, Message[]>;
  /** Contenus reçus par POST /groupes/:id/messages : [groupeId, contenu]. */
  messagesRecus: [string, string][];
  /** Votes reçus par PUT /groupes/:id/messages/:messageId/vote : [messageId, optionId]. */
  votesRecus: [string, string][];
  /** Retraits reçus par DELETE /groupes/:id/messages/:messageId : [groupeId, messageId]. */
  messagesSupprimes: [string, string][];
  /** Propositions d'activité de chaque groupe, la plus récente d'abord. */
  propositions: Map<string, Proposition[]>;
  /** Corps reçus par POST /groupes/:id/propositions : [groupeId, corps]. */
  propositionsRecues: [string, CreationProposition][];
  /** Activités du calendrier de chaque groupe, dans l'ordre chronologique. */
  activites: Map<string, Activite[]>;
  /** Corps reçus par POST /groupes/:id/activites : [groupeId, corps]. */
  activitesRecues: [string, CreationActivite][];
  /** Lieux trouvés pour chaque texte cherché (US21) ; absent : aucun. */
  lieux: Map<string, LieuTrouve[]>;
  /** Recherches reçues par GET /groupes/:id/lieux, dans l'ordre. */
  recherchesLieux: string[];
  /** Adresse rendue pour tout point touché (US21). */
  adressePoint: string | null;
  /** Carte de chaque groupe (T10.1) ; absente : carte vide. */
  cartes: Map<string, CarteGroupe>;
  /** Trajets de chaque groupe (T10.2) ; absents : aucun trajet. */
  trajets: Map<string, TrajetsGroupe>;
  /** Disponibilités des membres de chaque groupe, dans l'ordre chronologique (T09.1). */
  disponibilites: Map<string, Disponibilite[]>;
  /** Corps reçus par POST /groupes/:id/disponibilites : [groupeId, corps]. */
  disponibilitesRecues: [string, AjoutDisponibilite][];
  /** Retraits reçus par DELETE /groupes/:id/disponibilites/:disponibiliteId : [groupeId, disponibiliteId]. */
  disponibilitesRetirees: [string, string][];
  /** Éléments de la liste commune de chaque groupe, dans l'ordre d'ajout (GET les ordonne). */
  elementsListe: Map<string, ElementListe[]>;
  /** Liste personnelle de l'utilisateur connecté (T06.4), dans l'ordre d'ajout (GET l'ordonne). */
  elementsPersonnels: ElementPersonnel[];
  /** Réponse imposée à POST /groupes/:id/liste/elements (ex. 409 LISTE_PLEINE) ; sinon 201. */
  refusAjoutElement?: { statut: number; code: string; message: string };
  /** Refus imposé aux coches d'élément de liste (sinon 200, ou 404 s'il n'existe pas). */
  refusCocheElement?: { statut: number; code: string; message: string };
  /** Refus imposé au prochain retrait d'élément de liste (sinon 204, ou 404 s'il n'existe pas). */
  refusRetraitElement?: { statut: number; code: string; message: string };
  /** Photos de la galerie de chaque groupe, les plus récentes d'abord (T07.1). */
  photosGalerie: Map<string, PhotoGalerie[]>;
  /** Identifiants des photos aimées de chaque groupe, la dernière aimée en premier (T07.8). */
  photosAimees: Map<string, string[]>;
  /**
   * « J'aime » en panne : PUT et DELETE …/aime répondent 500, sans rien changer (`true`) ;
   * `'relecture'` : la relecture de la galerie échoue aussi.
   */
  aimeEnPanne: boolean | 'relecture';
  /** Fichiers déposés sur les URL présignées du stockage : type et taille. */
  depotsPhotos: { url: string; type: string; taille: number }[];
  /** Corps reçus par POST /groupes/:groupeId/photos (validation d'une photo et de sa miniature). */
  ajoutsPhotos: AjoutPhotoGalerie[];
  /** Refus imposé à chaque POST /groupes/:id/photos (ex. 400 PHOTO_INVALIDE) ; sinon 201. */
  refusAjoutPhoto?: { statut: number; code: string; message: string };
  /** Corps reçus par POST /groupes/:id/photos/suppression (T07.6) : [groupeId, ids]. */
  suppressionsPhotos: [string, string[]][];
  /** Refus imposé à la prochaine suppression de photos (ex. 403) ; sinon 200. */
  refusSuppressionPhotos?: { statut: number; code: string; message: string };
  /** Corps reçus par PUT /groupes/:id/activites/:activiteId : [groupeId, activiteId, corps]. */
  activitesModifiees: [string, string, CreationActivite][];
  /** Retraits reçus par DELETE /groupes/:id/activites/:activiteId : [groupeId, activiteId]. */
  activitesSupprimees: [string, string][];
  /** Suppressions reçues par DELETE /groupes/:id/propositions/:propositionId : [groupeId, propositionId]. */
  propositionsSupprimees: [string, string][];
  /**
   * Envoi de message en panne : POST /groupes/:id/messages répond 500, sans rien enregistrer
   * (`true`) ou après avoir enregistré le message (`'reponsePerdue'`) ; `'refus'` : 403, comme
   * pour un membre retiré entre-temps.
   */
  messagerieEnPanne: boolean | 'reponsePerdue' | 'refus';
  /**
   * Version des conditions d'utilisation acceptée (T15.8) : vaut la version en vigueur au départ ;
   * null ou une ancienne version et /auth/moi demande une nouvelle acceptation.
   */
  conditionsVersion: number | null;
  /** Versions reçues par POST /profil/conditions (y compris refusées). */
  conditionsRecues: number[];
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
  const appareils = new Set<string>();
  const notificationsCoupees = new Set<string>();
  let n = 0;
  const etat = {
    profil: {
      pseudo: 'lea',
      prenom: 'Léa',
      bio: null,
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    } as Profil | null,
    pseudosPris: new Set<string>(),
    /** Prénom donné par Apple au premier passage, tant que le profil n'est pas créé. */
    prenomApple: null as string | null,
    pasAdmin: false,
    remboursementRefuse: false,
    comptesSupprimes: 0,
    centresEnPanne: false,
    conditionsVersion: CONDITIONS_UTILISATION.version as number | null,
    suppressionEnPanne: false,
    compteApple: false,
    messagerieEnPanne: false as ApiSimulee['messagerieEnPanne'],
    refusAjoutElement: undefined as ApiSimulee['refusAjoutElement'],
    refusRetraitElement: undefined as ApiSimulee['refusRetraitElement'],
    refusCocheElement: undefined as ApiSimulee['refusCocheElement'],
    refusAjoutPhoto: undefined as ApiSimulee['refusAjoutPhoto'],
    adressePoint: null as string | null,
    aimeEnPanne: false as ApiSimulee['aimeEnPanne'],
    refusSuppressionPhotos: undefined as ApiSimulee['refusSuppressionPhotos'],
  };
  const photosGalerie: ApiSimulee['photosGalerie'] = new Map();
  const photosAimees: ApiSimulee['photosAimees'] = new Map();
  const suppressionsPhotos: ApiSimulee['suppressionsPhotos'] = [];
  const depotsPhotos: ApiSimulee['depotsPhotos'] = [];
  const ajoutsPhotos: ApiSimulee['ajoutsPhotos'] = [];
  const corpsSuppression: unknown[] = [];
  const messages: ApiSimulee['messages'] = new Map();
  const messagesRecus: ApiSimulee['messagesRecus'] = [];
  const votesRecus: ApiSimulee['votesRecus'] = [];
  const messagesSupprimes: ApiSimulee['messagesSupprimes'] = [];
  const pseudosExistants = new Set<string>();
  const membresAjoutes: ApiSimulee['membresAjoutes'] = [];
  const membres: ApiSimulee['membres'] = new Map();
  const accueils: ApiSimulee['accueils'] = new Map();
  const vusRecus: ApiSimulee['vusRecus'] = [];
  const motsRecus: ApiSimulee['motsRecus'] = [];
  const membresRetires: ApiSimulee['membresRetires'] = [];
  const transfertsAdmin: ApiSimulee['transfertsAdmin'] = [];
  const departs: string[] = [];
  const liensCrees: string[] = [];
  const depenses: ApiSimulee['depenses'] = new Map();
  const depensesRecues: ApiSimulee['depensesRecues'] = [];
  const propositions: ApiSimulee['propositions'] = new Map();
  const elementsListe: ApiSimulee['elementsListe'] = new Map();
  const elementsPersonnels: ApiSimulee['elementsPersonnels'] = [];
  const propositionsRecues: ApiSimulee['propositionsRecues'] = [];
  const activites: ApiSimulee['activites'] = new Map();
  const activitesRecues: ApiSimulee['activitesRecues'] = [];
  const lieux: ApiSimulee['lieux'] = new Map();
  const recherchesLieux: string[] = [];
  const cartes: ApiSimulee['cartes'] = new Map();
  const trajets: ApiSimulee['trajets'] = new Map();
  const disponibilites: ApiSimulee['disponibilites'] = new Map();
  const disponibilitesRecues: ApiSimulee['disponibilitesRecues'] = [];
  const disponibilitesRetirees: ApiSimulee['disponibilitesRetirees'] = [];
  const propositionsSupprimees: ApiSimulee['propositionsSupprimees'] = [];
  const activitesModifiees: ApiSimulee['activitesModifiees'] = [];
  const activitesSupprimees: ApiSimulee['activitesSupprimees'] = [];
  const modificationsRecues: ApiSimulee['modificationsRecues'] = [];
  const suppressions: string[] = [];
  /** Dépense telle que l'API la renverrait pour ce corps, modifiable par son auteur. */
  const versDepense = (groupeId: string, id: string, recu: CreationDepense): Depense => {
    const liste = membres.get(groupeId) ?? [];
    const pseudo = (u: string) => liste.find((m) => m.utilisateurId === u)?.pseudo ?? u;
    const parts = partsEgales(recu.montantCentimes, recu.participantIds.length);
    return {
      id,
      titre: recu.titre.trim(),
      montantCentimes: recu.montantCentimes,
      devise: 'EUR',
      date: recu.date ?? '2027-01-01',
      payeur: { utilisateurId: recu.payeurId, pseudo: pseudo(recu.payeurId) },
      participants: recu.participantIds.map((u, i) => ({
        utilisateurId: u,
        pseudo: pseudo(u),
        partCentimes: parts[i] ?? 0,
      })),
      peutModifier: true,
    };
  };
  const soldes: ApiSimulee['soldes'] = new Map();
  const remboursementsRecus: ApiSimulee['remboursementsRecus'] = [];
  const invitations: ApiSimulee['invitations'] = new Map();
  const groupes: ApiSimulee['groupes'] = [];
  const conditionsRecues: number[] = [];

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
    // Dépôt sur une URL présignée du stockage (pas l'API) : accepté tel quel.
    if ((entree as string).startsWith('https://stockage.test/') && init?.method === 'PUT') {
      depotsPhotos.push({
        url: entree as string,
        type: (init.headers as Record<string, string>)['Content-Type'] ?? '',
        taille: (init.body as Blob).size,
      });
      return Promise.resolve(reponse(200, {}));
    }
    const [chemin = '', chaineRequete = ''] = (entree as string)
      .replace(/^.*\/api\/v1/, '')
      .split('?');
    const corps = (init?.body ? JSON.parse(init.body as string) : {}) as Corps;
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
    switch (chemin) {
      case '/auth/inscription':
        if (corps.email && !comptes.has(corps.email)) {
          comptes.set(corps.email, corps.motDePasse ?? '');
          etat.profil = null;
        }
        return Promise.resolve(reponse(202, { message: 'ok' }));
      case '/auth/mot-de-passe-oublie':
        return Promise.resolve(
          reponse(202, {
            message: 'Si un compte existe avec cet e-mail, un lien vient de lui être envoyé.',
          }),
        );
      case '/auth/connexion':
        if (corps.email && comptes.get(corps.email) === corps.motDePasse) {
          return Promise.resolve(reponse(200, emettre()));
        }
        return Promise.resolve(
          erreur(401, 'IDENTIFIANTS_INVALIDES', 'E-mail ou mot de passe incorrect.'),
        );
      case '/auth/google':
        // « google-nouveau » : premier passage (profil à créer) ; « google-pris » : e-mail déjà utilisé.
        if (corps.jetonIdentite === 'google-nouveau') {
          etat.profil = null;
          return Promise.resolve(reponse(200, emettre()));
        }
        if (corps.jetonIdentite === 'google-pris') {
          return Promise.resolve(
            erreur(409, 'COMPTE_EXISTANT', 'Un compte existe déjà avec cet e-mail.'),
          );
        }
        return Promise.resolve(erreur(401, 'JETON_GOOGLE_INVALIDE', 'Connexion Google refusée.'));
      case '/auth/apple':
        // « apple-nouveau » : premier passage, le prénom donné par Apple est gardé dans le profil.
        if (corps.jetonIdentite === 'apple-nouveau') {
          etat.profil = null;
          etat.prenomApple = corps.prenom ?? null;
          return Promise.resolve(reponse(200, emettre()));
        }
        return Promise.resolve(erreur(401, 'JETON_APPLE_INVALIDE', 'Connexion Apple refusée.'));
      case '/auth/rafraichir':
        if (corps.jetonRafraichissement && jetonsValides.delete(corps.jetonRafraichissement)) {
          return Promise.resolve(reponse(200, emettre()));
        }
        return Promise.resolve(erreur(401, 'SESSION_INVALIDE', 'Session expirée.'));
      case '/auth/deconnexion':
        jetonsValides.delete(corps.jetonRafraichissement ?? '');
        appareils.delete(corps.jetonAppareil ?? '');
        return Promise.resolve(reponse(204));
      case '/auth/moi':
        if (accesValides.has(auth.replace('Bearer ', ''))) {
          const profil = etat.profil ?? {
            pseudo: 'voyageur_0a1b2c',
            prenom: etat.prenomApple,
            bio: null,
            centresInteret: [],
            paysVisites: 0,
            voyages: 0,
          };
          return Promise.resolve(
            reponse(200, {
              id: ID_MOI,
              email: 'a@b.fr',
              ...profil,
              profilCree: !!etat.profil,
              conditionsAcceptees: etat.conditionsVersion === CONDITIONS_UTILISATION.version,
            }),
          );
        }
        return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
      case '/profil/centres-interet': {
        if (!accesValides.has(auth.replace('Bearer ', ''))) {
          return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
        }
        if (etat.centresEnPanne) {
          return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Une erreur est survenue.'));
        }
        const profil = etat.profil ?? {
          pseudo: 'lea',
          prenom: null,
          bio: null,
          centresInteret: [],
          paysVisites: 0,
          voyages: 0,
        };
        etat.profil = { ...profil, centresInteret: corps.centresInteret ?? [] };
        return Promise.resolve(reponse(200, etat.profil));
      }
      case '/profil/export': {
        if (!accesValides.has(auth.replace('Bearer ', ''))) {
          return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
        }
        return Promise.resolve(
          reponse(200, {
            exporteLe: '2026-12-20T10:00:00.000Z',
            compte: { id: ID_MOI, email: 'a@b.fr', ...etat.profil, connexions: [] },
            groupes: [],
            depenses: [],
            messages: [],
          }),
        );
      }
      case '/profil/conditions': {
        if (!accesValides.has(auth.replace('Bearer ', ''))) {
          return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
        }
        conditionsRecues.push(corps.version ?? 0);
        if (corps.version !== CONDITIONS_UTILISATION.version) {
          return Promise.resolve(
            erreur(409, CODE_CONDITIONS_PERIMEES, 'Les conditions d’utilisation ont changé.'),
          );
        }
        etat.conditionsVersion = corps.version;
        return Promise.resolve(reponse(204));
      }
      case '/profil': {
        if (!accesValides.has(auth.replace('Bearer ', ''))) {
          return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
        }
        // DELETE supprime le compte : toutes les sessions sont fermées.
        if (init?.method === 'DELETE') {
          corpsSuppression.push(corps);
          if (etat.suppressionEnPanne) {
            return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Une erreur est survenue.'));
          }
          if (etat.compteApple && !corps.apple && !corps.sansRevocationApple) {
            return Promise.resolve(
              erreur(
                409,
                'REVOCATION_APPLE_REQUISE',
                'Confirme avec Apple pour supprimer ton compte.',
              ),
            );
          }
          etat.comptesSupprimes += 1;
          jetonsValides.clear();
          accesValides.clear();
          return Promise.resolve(reponse(204));
        }
        if (etat.pseudosPris.has((corps.pseudo ?? '').toLowerCase())) {
          return Promise.resolve(
            erreur(409, 'PSEUDO_PRIS', 'Ce pseudo est déjà pris, choisis-en un autre.'),
          );
        }
        // POST crée le profil (201), PUT le remplace (200).
        etat.profil = {
          pseudo: corps.pseudo ?? '',
          prenom: corps.prenom ?? null,
          bio: corps.bio ?? null,
          centresInteret: etat.profil?.centresInteret ?? [],
          paysVisites: etat.profil?.paysVisites ?? 0,
          voyages: etat.profil?.voyages ?? 0,
        };
        return Promise.resolve(reponse(init?.method === 'PUT' ? 200 : 201, etat.profil));
      }
      case '/groupes': {
        if (!accesValides.has(auth.replace('Bearer ', ''))) {
          return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
        }
        // GET : les groupes créés pendant le test, comme si l'utilisateur en était l'admin.
        if ((init?.method ?? 'GET') === 'GET') {
          return Promise.resolve(
            reponse(
              200,
              groupes.map((g) => ({ role: 'ADMIN', ...g })),
            ),
          );
        }
        const recu = JSON.parse(init?.body as string) as Omit<Groupe, 'id' | 'role'>;
        const groupe = { ...recu, id: `groupe-${String(groupes.length + 1)}` };
        groupes.push(groupe);
        return Promise.resolve(reponse(201, { ...groupe, role: 'ADMIN' }));
      }
      default: {
        const detail = /^\/groupes\/([^/]+)\/depenses\/([^/]+)$/.exec(chemin);
        if (detail) {
          const groupeId = detail[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const depenseId = detail[2] ?? '';
          const liste = depenses.get(groupeId) ?? [];
          const trouvee = liste.find((d) => d.id === depenseId);
          if (!trouvee) {
            return Promise.resolve(
              erreur(404, 'DEPENSE_INTROUVABLE', 'Cette dépense n’existe pas.'),
            );
          }
          const methode = init?.method ?? 'GET';
          if (methode !== 'GET' && !trouvee.peutModifier) {
            return Promise.resolve(
              erreur(403, 'DEPENSE_NON_MODIFIABLE', 'Seul l’auteur peut la modifier.'),
            );
          }
          if (methode === 'DELETE') {
            suppressions.push(depenseId);
            depenses.set(
              groupeId,
              liste.filter((d) => d.id !== depenseId),
            );
            return Promise.resolve(reponse(204));
          }
          if (methode === 'PUT') {
            const recu = JSON.parse(init?.body as string) as CreationDepense;
            modificationsRecues.push([depenseId, recu]);
            const modifiee = versDepense(groupeId, depenseId, { date: trouvee.date, ...recu });
            depenses.set(
              groupeId,
              liste.map((d) => (d.id === depenseId ? modifiee : d)),
            );
            return Promise.resolve(reponse(200, modifiee));
          }
          return Promise.resolve(reponse(200, trouvee));
        }
        const demandeSoldes = /^\/groupes\/([^/]+)\/(soldes|remboursements)$/.exec(chemin);
        if (demandeSoldes) {
          const groupeId = demandeSoldes[1] ?? '';
          const liste = membres.get(groupeId);
          if (!liste) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if (demandeSoldes[2] === 'remboursements' && init?.method === 'POST') {
            if (etat.remboursementRefuse) {
              return Promise.resolve(
                erreur(
                  409,
                  'REMBOURSEMENT_TROP_ELEVE',
                  'Ce remboursement dépasse ce qui reste à payer.',
                ),
              );
            }
            const recu = JSON.parse(init.body as string) as NouveauRemboursement;
            remboursementsRecus.push([groupeId, recu]);
            const pseudo = (id: string) => liste.find((m) => m.utilisateurId === id)?.pseudo ?? '?';
            return Promise.resolve(
              reponse(201, {
                id: `remboursement-${String(remboursementsRecus.length)}`,
                de: { utilisateurId: recu.deId, pseudo: pseudo(recu.deId) },
                a: { utilisateurId: recu.aId, pseudo: pseudo(recu.aId) },
                montantCentimes: recu.montantCentimes,
                devise: 'EUR',
              }),
            );
          }
          // Remboursements reçus : une dépense de celui qui rembourse, pour le seul bénéficiaire.
          const transferts = remboursementsRecus
            .filter(([g]) => g === groupeId)
            .map(([, r]) => ({
              payeurId: r.deId,
              montantCentimes: r.montantCentimes,
              parts: [{ utilisateurId: r.aId, partCentimes: r.montantCentimes }],
            }));
          const imposes = soldes.get(groupeId);
          const calcules = calculerSoldes(
            (imposes?.soldes ?? liste).map((m) => m.utilisateurId),
            [
              ...(imposes
                ? []
                : (depenses.get(groupeId) ?? []).map((d) => ({
                    payeurId: d.payeur.utilisateurId,
                    montantCentimes: d.montantCentimes,
                    parts: d.participants,
                  }))),
              ...transferts,
            ],
          );
          const corps: ListeSoldes = imposes
            ? {
                devise: imposes.devise,
                soldes: imposes.soldes.map((m) => ({
                  ...m,
                  soldeCentimes: m.soldeCentimes + (calcules.get(m.utilisateurId) ?? 0),
                })),
              }
            : {
                devise: 'EUR',
                soldes: liste.map((m) => ({
                  utilisateurId: m.utilisateurId,
                  pseudo: m.pseudo,
                  soldeCentimes: calcules.get(m.utilisateurId) ?? 0,
                  parti: false,
                })),
              };
          if (demandeSoldes[2] === 'soldes') return Promise.resolve(reponse(200, corps));
          const remboursements: ListeRemboursements = {
            devise: corps.devise,
            remboursements: calculerVirements(corps.soldes).map(({ de, a, montantCentimes }) => ({
              de: { utilisateurId: de.utilisateurId, pseudo: de.pseudo, parti: de.parti },
              a: { utilisateurId: a.utilisateurId, pseudo: a.pseudo, parti: a.parti },
              montantCentimes,
            })),
          };
          return Promise.resolve(reponse(200, remboursements));
        }
        const messagerie = /^\/groupes\/([^/]+)\/messages$/.exec(chemin);
        if (messagerie) {
          const groupeId = messagerie[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if ((init?.method ?? 'GET') === 'GET') {
            // Même pagination que l'API : les derniers, ou ceux qui précèdent `avant`.
            const tous = messages.get(groupeId) ?? [];
            const avant = new URLSearchParams(chaineRequete).get('avant');
            const fin = avant === null ? tous.length : tous.findIndex((m) => m.id === avant);
            if (fin < 0) return Promise.resolve(erreur(404, 'MESSAGE_INTROUVABLE', 'Introuvable.'));
            const debut = Math.max(0, fin - MESSAGES_PAR_PAGE);
            return Promise.resolve(
              reponse(200, { messages: tous.slice(debut, fin), plusAnciens: debut > 0 }),
            );
          }
          if (etat.messagerieEnPanne === true) {
            return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Erreur interne.'));
          }
          if (etat.messagerieEnPanne === 'refus') {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const { id, contenu, options, photoId } = JSON.parse(init?.body as string) as {
            id?: string;
            contenu: string;
            options?: string[];
            photoId?: string;
          };
          // Photo jointe (T03.5) : une photo de la galerie simulée du groupe.
          const photo = photoId
            ? (photosGalerie.get(groupeId) ?? []).find((p) => p.id === photoId)
            : undefined;
          if (photoId && !photo) {
            return Promise.resolve(erreur(404, 'PHOTO_INTROUVABLE', 'Photo introuvable.'));
          }
          // Comme l'API : un nouvel essai avec le même identifiant renvoie le message enregistré.
          const deja = messages.get(groupeId)?.find((m) => m.id === id);
          if (deja) return Promise.resolve(reponse(201, deja));
          messagesRecus.push([groupeId, contenu]);
          const message: Message = {
            id: id ?? `00000000-0000-4000-9000-${String(messagesRecus.length).padStart(12, '0')}`,
            groupeId,
            contenu: contenu.trim(),
            creeLe: new Date().toISOString(),
            auteur: { utilisateurId: ID_MOI, pseudo: etat.profil?.pseudo ?? 'lea' },
          };
          if (photo) {
            const { id: idPhoto, url, expireLe, miniature } = photo;
            message.photo = { id: idPhoto, url, expireLe, miniature };
          }
          if (options) {
            message.sondage = {
              options: options.map((libelle, i) => ({
                id: `00000000-0000-4000-a000-${String(messagesRecus.length * 10 + i).padStart(12, '0')}`,
                libelle,
                votants: [],
              })),
            };
          }
          messages.set(groupeId, [...(messages.get(groupeId) ?? []), message]);
          if (etat.messagerieEnPanne === 'reponsePerdue') {
            return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Erreur interne.'));
          }
          return Promise.resolve(reponse(201, message));
        }
        const retraitMessage = /^\/groupes\/([^/]+)\/messages\/([^/]+)$/.exec(chemin);
        if (retraitMessage && init?.method === 'DELETE') {
          const [, groupeId = '', messageId = ''] = retraitMessage;
          if (etat.messagerieEnPanne === true) {
            return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Erreur interne.'));
          }
          // Comme l'API : seul l'auteur retire son message ; inconnu ou déjà retiré, 404.
          const vise = messages.get(groupeId)?.find((m) => m.id === messageId);
          if (!vise) return Promise.resolve(erreur(404, 'MESSAGE_INTROUVABLE', 'Introuvable.'));
          if (vise.auteur.utilisateurId !== ID_MOI) {
            return Promise.resolve(
              erreur(
                403,
                'MESSAGE_NON_SUPPRIMABLE',
                'Seul l’auteur d’un message peut le supprimer.',
              ),
            );
          }
          messagesSupprimes.push([groupeId, messageId]);
          messages.set(
            groupeId,
            (messages.get(groupeId) ?? []).filter((m) => m.id !== messageId),
          );
          return Promise.resolve(reponse(204));
        }
        const vote = /^\/groupes\/([^/]+)\/messages\/([^/]+)\/vote$/.exec(chemin);
        if (vote && init?.method === 'PUT') {
          const [, groupeId = '', messageId] = vote;
          if (etat.messagerieEnPanne === true) {
            return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Erreur interne.'));
          }
          const { optionId } = JSON.parse(init.body as string) as { optionId: string };
          const sondage = messages.get(groupeId)?.find((m) => m.id === messageId);
          if (!sondage?.sondage?.options.some((o) => o.id === optionId)) {
            return Promise.resolve(erreur(404, 'SONDAGE_INTROUVABLE', 'Sondage introuvable.'));
          }
          votesRecus.push([messageId ?? '', optionId]);
          // Comme l'API : un seul vote par membre, le nouveau remplace l'ancien.
          const modifie: Message = {
            ...sondage,
            sondage: {
              options: sondage.sondage.options.map((o) => ({
                ...o,
                votants: [
                  ...o.votants.filter((v) => v !== ID_MOI),
                  ...(o.id === optionId ? [ID_MOI] : []),
                ],
              })),
            },
          };
          messages.set(
            groupeId,
            (messages.get(groupeId) ?? []).map((m) => (m.id === messageId ? modifie : m)),
          );
          return Promise.resolve(reponse(200, modifie));
        }
        const depense = /^\/groupes\/([^/]+)\/depenses$/.exec(chemin);
        if (depense) {
          const groupeId = depense[1] ?? '';
          const liste = membres.get(groupeId);
          if (!liste) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if ((init?.method ?? 'GET') === 'GET') {
            const liste = [...(depenses.get(groupeId) ?? [])];
            return Promise.resolve(
              reponse(200, {
                devise: 'EUR',
                totalCentimes: liste.reduce((total, d) => total + d.montantCentimes, 0),
                depenses: liste,
              }),
            );
          }
          const recu = JSON.parse(init?.body as string) as CreationDepense;
          depensesRecues.push([groupeId, recu]);
          const creee = versDepense(groupeId, `depense-${String(depensesRecues.length)}`, recu);
          depenses.set(groupeId, [creee, ...(depenses.get(groupeId) ?? [])]);
          return Promise.resolve(reponse(201, creee));
        }
        const demandeListe = /^\/groupes\/([^/]+)\/liste$/.exec(chemin);
        if (demandeListe && (init?.method ?? 'GET') === 'GET') {
          const groupeId = demandeListe[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          return Promise.resolve(
            reponse(200, {
              id: `liste-${groupeId}`,
              groupeId,
              creeLe: '2026-04-01T08:00:00.000Z',
              elements: ordonnerElements(elementsListe.get(groupeId) ?? []),
            }),
          );
        }
        const ajoutElement = /^\/groupes\/([^/]+)\/liste\/elements$/.exec(chemin);
        if (ajoutElement && init?.method === 'POST') {
          const groupeId = ajoutElement[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const refus = etat.refusAjoutElement;
          if (refus) return Promise.resolve(erreur(refus.statut, refus.code, refus.message));
          const { libelle } = JSON.parse(init.body as string) as { libelle: string };
          const existants = elementsListe.get(groupeId) ?? [];
          const element: ElementListe = {
            id: `element-${String(existants.length + 1)}`,
            libelle,
            creeLe: '2026-04-01T09:00:00.000Z',
            fait: false,
            faitPar: null,
          };
          elementsListe.set(groupeId, [...existants, element]);
          return Promise.resolve(reponse(201, element));
        }
        const cocheElement = /^\/groupes\/([^/]+)\/liste\/elements\/([^/]+)$/.exec(chemin);
        if (cocheElement && init?.method === 'PATCH') {
          const [, groupeId = '', elementId] = cocheElement;
          const membre = membres.get(groupeId)?.find((m) => m.utilisateurId === ID_MOI);
          if (!membre) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const refus = etat.refusCocheElement;
          if (refus) return Promise.resolve(erreur(refus.statut, refus.code, refus.message));
          const { fait } = JSON.parse(init.body as string) as { fait: boolean };
          const existants = elementsListe.get(groupeId) ?? [];
          const vise = existants.find((e) => e.id === elementId);
          if (!vise) {
            return Promise.resolve(
              erreur(404, 'ELEMENT_INTROUVABLE', 'Cet élément n’est plus dans la liste.'),
            );
          }
          const coche: ElementListe = {
            ...vise,
            fait,
            faitPar: fait ? { utilisateurId: ID_MOI, pseudo: membre.pseudo } : null,
          };
          elementsListe.set(
            groupeId,
            existants.map((e) => (e.id === elementId ? coche : e)),
          );
          return Promise.resolve(reponse(200, coche));
        }
        const retraitElement = /^\/groupes\/([^/]+)\/liste\/elements\/([^/]+)$/.exec(chemin);
        if (retraitElement && init?.method === 'DELETE') {
          const groupeId = retraitElement[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const refus = etat.refusRetraitElement;
          if (refus) return Promise.resolve(erreur(refus.statut, refus.code, refus.message));
          const existants = elementsListe.get(groupeId) ?? [];
          const restants = existants.filter((e) => e.id !== retraitElement[2]);
          if (restants.length === existants.length) {
            return Promise.resolve(
              erreur(404, 'ELEMENT_INTROUVABLE', 'Cet élément n’est plus dans la liste.'),
            );
          }
          elementsListe.set(groupeId, restants);
          return Promise.resolve(reponse(204));
        }
        if (chemin === '/notifications/appareil' && init?.method === 'PUT') {
          appareils.add(corps.jeton ?? '');
          return Promise.resolve(reponse(204));
        }
        const notifications = /^\/groupes\/([^/]+)\/notifications$/.exec(chemin);
        if (notifications) {
          const groupeId = notifications[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if (init?.method === 'PUT') {
            if (corps.coupees) notificationsCoupees.add(groupeId);
            else notificationsCoupees.delete(groupeId);
          }
          return Promise.resolve(reponse(200, { coupees: notificationsCoupees.has(groupeId) }));
        }
        if (chemin === '/liste-personnelle' && (init?.method ?? 'GET') === 'GET') {
          return Promise.resolve(reponse(200, { elements: ordonnerElements(elementsPersonnels) }));
        }
        if (chemin === '/liste-personnelle/elements' && init?.method === 'POST') {
          const { libelle } = JSON.parse(init.body as string) as { libelle: string };
          const element: ElementPersonnel = {
            id: `perso-${String(elementsPersonnels.length + 1)}`,
            libelle,
            creeLe: '2026-04-01T09:00:00.000Z',
            fait: false,
          };
          elementsPersonnels.push(element);
          return Promise.resolve(reponse(201, element));
        }
        const elementPerso = /^\/liste-personnelle\/elements\/([^/]+)$/.exec(chemin);
        if (elementPerso) {
          const index = elementsPersonnels.findIndex((e) => e.id === elementPerso[1]);
          const vise = elementsPersonnels[index];
          if (!vise) {
            return Promise.resolve(
              erreur(404, 'ELEMENT_INTROUVABLE', 'Cet élément n’est plus dans la liste.'),
            );
          }
          if (init?.method === 'DELETE') {
            elementsPersonnels.splice(index, 1);
            return Promise.resolve(reponse(204));
          }
          const { fait } = JSON.parse(init?.body as string) as { fait: boolean };
          const coche: ElementPersonnel = { ...vise, fait };
          elementsPersonnels[index] = coche;
          return Promise.resolve(reponse(200, coche));
        }
        const suppressionPhotos = /^\/groupes\/([^/]+)\/photos\/suppression$/.exec(chemin);
        if (suppressionPhotos && init?.method === 'POST') {
          const groupeId = suppressionPhotos[1] ?? '';
          const { ids } = JSON.parse(init.body as string) as { ids: string[] };
          suppressionsPhotos.push([groupeId, ids]);
          const refus = etat.refusSuppressionPhotos;
          if (refus) {
            etat.refusSuppressionPhotos = undefined;
            return Promise.resolve(erreur(refus.statut, refus.code, refus.message));
          }
          const existantes = photosGalerie.get(groupeId) ?? [];
          photosGalerie.set(
            groupeId,
            existantes.filter((p) => !ids.includes(p.id)),
          );
          return Promise.resolve(reponse(200, { supprimees: ids.length }));
        }
        const aime = /^\/groupes\/([^/]+)\/photos\/([^/]+)\/aime$/.exec(chemin);
        if (aime) {
          const [, groupeId = '', photoId = ''] = aime;
          if (etat.aimeEnPanne) {
            return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Une erreur est survenue.'));
          }
          const autres = (photosAimees.get(groupeId) ?? []).filter((p) => p !== photoId);
          photosAimees.set(groupeId, init?.method === 'PUT' ? [photoId, ...autres] : autres);
          return Promise.resolve(reponse(204));
        }
        const photos = /^\/groupes\/([^/]+)\/photos(\/envois)?$/.exec(chemin);
        if (photos) {
          const groupeId = photos[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const existantes = photosGalerie.get(groupeId) ?? [];
          if ((init?.method ?? 'GET') === 'GET') {
            if (etat.aimeEnPanne === 'relecture') {
              return Promise.resolve(erreur(500, 'ERREUR_INTERNE', 'Une erreur est survenue.'));
            }
            // Tri (T07.7) : `existantes` est rangée de la plus récente à la plus ancienne.
            // Par auteur, comme l'API : les photos d'un auteur restent les plus récentes d'abord.
            const parametres = new URLSearchParams(chaineRequete);
            const sens = parametres.get('ordre') === 'asc' ? 1 : -1;
            const triees =
              parametres.get('tri') === 'auteur'
                ? [...existantes].sort(
                    (a, b) => sens * a.auteur.pseudo.localeCompare(b.auteur.pseudo),
                  )
                : sens === 1
                  ? [...existantes].reverse()
                  : [...existantes];
            return Promise.resolve(
              reponse(200, {
                photos: triees,
                aimees: (photosAimees.get(groupeId) ?? []).flatMap((idAimee) =>
                  existantes.filter((p) => p.id === idAimee),
                ),
              }),
            );
          }
          if (photos[2]) {
            const demande = JSON.parse(init?.body as string) as { photos: unknown[] };
            return Promise.resolve(
              reponse(201, {
                envois: demande.photos.map((_, i) => {
                  const rang = String(depotsPhotos.length + 2 * i);
                  const rangMiniature = String(depotsPhotos.length + 2 * i + 1);
                  return {
                    cle: `envois/${groupeId}/envoi-${rang}.jpg`,
                    url: `https://stockage.test/envoi-${rang}`,
                    expireLe: '2030-01-01T00:00:00.000Z',
                    miniature: {
                      cle: `envois/${groupeId}/envoi-${rangMiniature}.jpg`,
                      url: `https://stockage.test/envoi-${rangMiniature}`,
                      expireLe: '2030-01-01T00:00:00.000Z',
                    },
                  };
                }),
              }),
            );
          }
          ajoutsPhotos.push(corps as unknown as AjoutPhotoGalerie);
          const refus = etat.refusAjoutPhoto;
          if (refus) return Promise.resolve(erreur(refus.statut, refus.code, refus.message));
          const rang = String(existantes.length + 1);
          const photo: PhotoGalerie = {
            id: `photo-${rang}`,
            creeLe: '2026-04-01T09:00:00.000Z',
            auteur: { utilisateurId: ID_MOI, pseudo: etat.profil?.pseudo ?? 'lea' },
            url: `https://stockage.test/lecture-${rang}`,
            expireLe: '2030-01-01T00:00:00.000Z',
            miniature: {
              url: `https://stockage.test/miniature-${rang}`,
              expireLe: '2030-01-01T00:00:00.000Z',
            },
          };
          photosGalerie.set(groupeId, [photo, ...existantes]);
          return Promise.resolve(reponse(201, photo));
        }
        const demandeActivites = /^\/groupes\/([^/]+)\/activites$/.exec(chemin);
        if (demandeActivites) {
          const groupeId = demandeActivites[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if ((init?.method ?? 'GET') === 'GET') {
            return Promise.resolve(reponse(200, { activites: activites.get(groupeId) ?? [] }));
          }
          const recu = JSON.parse(init?.body as string) as CreationActivite;
          activitesRecues.push([groupeId, recu]);
          const creee: Activite = {
            id: `activite-${String(activitesRecues.length)}`,
            titre: recu.titre,
            date: recu.date,
            heure: recu.heure,
            lieu: recu.lieu ?? null,
            position: recu.position ?? null,
            description: recu.description ?? null,
            auteur: { utilisateurId: ID_MOI, pseudo: etat.profil?.pseudo ?? 'lea' },
            creeLe: new Date().toISOString(),
            peutSupprimer: true,
            peutModifier: true,
          };
          const triees = [...(activites.get(groupeId) ?? []), creee].sort((x, y) =>
            `${x.date} ${x.heure}`.localeCompare(`${y.date} ${y.heure}`),
          );
          activites.set(groupeId, triees);
          return Promise.resolve(reponse(201, creee));
        }
        if (/^\/groupes\/[^/]+\/lieux$/.test(chemin)) {
          const recherche = new URLSearchParams(chaineRequete).get('recherche') ?? '';
          recherchesLieux.push(recherche);
          return Promise.resolve(reponse(200, { lieux: lieux.get(recherche) ?? [] }));
        }
        if (/^\/groupes\/[^/]+\/lieux\/adresse$/.test(chemin)) {
          return Promise.resolve(reponse(200, { libelle: etat.adressePoint }));
        }
        const demandeCarte = /^\/groupes\/([^/]+)\/carte$/.exec(chemin);
        if (demandeCarte && (init?.method ?? 'GET') === 'GET') {
          const groupeId = demandeCarte[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          return Promise.resolve(
            reponse(200, cartes.get(groupeId) ?? { points: [], sansPosition: [] }),
          );
        }
        const demandeTrajets = /^\/groupes\/([^/]+)\/trajets$/.exec(chemin);
        if (demandeTrajets && (init?.method ?? 'GET') === 'GET') {
          const groupeId = demandeTrajets[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          return Promise.resolve(reponse(200, trajets.get(groupeId) ?? { trajets: [] }));
        }
        const demandeCreneaux = /^\/groupes\/([^/]+)\/disponibilites\/creneaux$/.exec(chemin);
        if (demandeCreneaux && (init?.method ?? 'GET') === 'GET') {
          const groupeId = demandeCreneaux[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const dureeMin = Number(new URLSearchParams(chaineRequete).get('dureeMin') ?? '2');
          // Jour fixe : les disponibilités des tests sont toutes après.
          const creneaux = meilleursCreneaux(
            disponibilites.get(groupeId) ?? [],
            dureeMin,
            '2026-12-01',
          );
          return Promise.resolve(reponse(200, { dureeMin, creneaux }));
        }
        const demandeDisponibilites = /^\/groupes\/([^/]+)\/disponibilites$/.exec(chemin);
        if (demandeDisponibilites) {
          const groupeId = demandeDisponibilites[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if ((init?.method ?? 'GET') === 'GET') {
            return Promise.resolve(
              reponse(200, { disponibilites: disponibilites.get(groupeId) ?? [] }),
            );
          }
          const recu = JSON.parse(init?.body as string) as AjoutDisponibilite;
          disponibilitesRecues.push([groupeId, recu]);
          const creee: Disponibilite = {
            id: `disponibilite-${String(disponibilitesRecues.length)}`,
            debut: recu.debut,
            fin: recu.fin,
            membre: { utilisateurId: ID_MOI, pseudo: etat.profil?.pseudo ?? 'lea' },
            creeLe: new Date().toISOString(),
          };
          const triees = [...(disponibilites.get(groupeId) ?? []), creee].sort((x, y) =>
            `${x.debut} ${x.fin}`.localeCompare(`${y.debut} ${y.fin}`),
          );
          disponibilites.set(groupeId, triees);
          return Promise.resolve(reponse(201, creee));
        }
        const retraitDisponibilite = /^\/groupes\/([^/]+)\/disponibilites\/([^/]+)$/.exec(chemin);
        if (retraitDisponibilite && init?.method === 'DELETE') {
          const groupeId = retraitDisponibilite[1] ?? '';
          const disponibiliteId = retraitDisponibilite[2] ?? '';
          const liste = disponibilites.get(groupeId) ?? [];
          const visee = liste.find((d) => d.id === disponibiliteId);
          if (!visee) {
            return Promise.resolve(
              erreur(
                404,
                'DISPONIBILITE_INTROUVABLE',
                'Cette disponibilité n’est plus dans le groupe.',
              ),
            );
          }
          if (visee.membre.utilisateurId !== ID_MOI) {
            return Promise.resolve(
              erreur(
                403,
                'DISPONIBILITE_NON_SUPPRIMABLE',
                'Tu ne peux retirer que tes propres disponibilités.',
              ),
            );
          }
          disponibilitesRetirees.push([groupeId, disponibiliteId]);
          disponibilites.set(
            groupeId,
            liste.filter((d) => d.id !== disponibiliteId),
          );
          return Promise.resolve(reponse(204));
        }
        const modificationActivite = /^\/groupes\/([^/]+)\/activites\/([^/]+)$/.exec(chemin);
        if (modificationActivite && init?.method === 'PUT') {
          const groupeId = modificationActivite[1] ?? '';
          const activiteId = modificationActivite[2] ?? '';
          const liste = activites.get(groupeId) ?? [];
          const visee = liste.find((a) => a.id === activiteId);
          if (!visee) {
            return Promise.resolve(
              erreur(404, 'ACTIVITE_INTROUVABLE', 'Cette activité n’est plus au calendrier.'),
            );
          }
          if (!visee.peutModifier) {
            return Promise.resolve(
              erreur(
                403,
                'ACTIVITE_NON_MODIFIABLE',
                'Seul l’auteur de l’activité ou l’administrateur peut la modifier.',
              ),
            );
          }
          const recu = JSON.parse(init.body as string) as CreationActivite;
          activitesModifiees.push([groupeId, activiteId, recu]);
          const modifiee: Activite = {
            ...visee,
            titre: recu.titre,
            date: recu.date,
            heure: recu.heure,
            lieu: recu.lieu ?? null,
            position: recu.position ?? null,
            description: recu.description ?? null,
          };
          activites.set(
            groupeId,
            liste
              .map((a) => (a.id === activiteId ? modifiee : a))
              .sort((x, y) => `${x.date} ${x.heure}`.localeCompare(`${y.date} ${y.heure}`)),
          );
          return Promise.resolve(reponse(200, modifiee));
        }
        const retraitActivite = /^\/groupes\/([^/]+)\/activites\/([^/]+)$/.exec(chemin);
        if (retraitActivite && init?.method === 'DELETE') {
          const groupeId = retraitActivite[1] ?? '';
          const activiteId = retraitActivite[2] ?? '';
          const liste = activites.get(groupeId) ?? [];
          const visee = liste.find((a) => a.id === activiteId);
          if (!visee) {
            return Promise.resolve(
              erreur(404, 'ACTIVITE_INTROUVABLE', 'Cette activité n’est plus au calendrier.'),
            );
          }
          if (!visee.peutSupprimer) {
            return Promise.resolve(
              erreur(
                403,
                'ACTIVITE_NON_SUPPRIMABLE',
                'Seul l’auteur de l’activité ou l’administrateur peut la retirer.',
              ),
            );
          }
          activitesSupprimees.push([groupeId, activiteId]);
          activites.set(
            groupeId,
            liste.filter((a) => a.id !== activiteId),
          );
          return Promise.resolve(reponse(204));
        }
        const demandePropositions = /^\/groupes\/([^/]+)\/propositions$/.exec(chemin);
        if (demandePropositions) {
          const groupeId = demandePropositions[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if ((init?.method ?? 'GET') === 'GET') {
            return Promise.resolve(
              reponse(200, { propositions: propositions.get(groupeId) ?? [] }),
            );
          }
          const recu = JSON.parse(init?.body as string) as CreationProposition;
          propositionsRecues.push([groupeId, recu]);
          const creee: Proposition = {
            id: `proposition-${String(propositionsRecues.length)}`,
            titre: recu.titre,
            description: recu.description ?? null,
            lieu: recu.lieu ?? null,
            position: recu.position ?? null,
            auteur: { utilisateurId: ID_MOI, pseudo: etat.profil?.pseudo ?? 'lea' },
            creeLe: new Date().toISOString(),
            peutSupprimer: true,
          };
          propositions.set(groupeId, [creee, ...(propositions.get(groupeId) ?? [])]);
          return Promise.resolve(reponse(201, creee));
        }
        const suppressionProposition = /^\/groupes\/([^/]+)\/propositions\/([^/]+)$/.exec(chemin);
        if (suppressionProposition && init?.method === 'DELETE') {
          const groupeId = suppressionProposition[1] ?? '';
          const propositionId = suppressionProposition[2] ?? '';
          const liste = propositions.get(groupeId) ?? [];
          const visee = liste.find((p) => p.id === propositionId);
          if (!visee) {
            return Promise.resolve(
              erreur(404, 'PROPOSITION_INTROUVABLE', 'Cette proposition n’existe plus.'),
            );
          }
          if (!visee.peutSupprimer) {
            return Promise.resolve(
              erreur(
                403,
                'PROPOSITION_NON_SUPPRIMABLE',
                'Seul l’auteur de la proposition ou l’administrateur peut la supprimer.',
              ),
            );
          }
          propositionsSupprimees.push([groupeId, propositionId]);
          propositions.set(
            groupeId,
            liste.filter((p) => p.id !== propositionId),
          );
          return Promise.resolve(reponse(204));
        }
        const resume = /^\/groupes\/([^/]+)\/(accueil|vu|mot)$/.exec(chemin);
        if (resume) {
          if (!accesValides.has(auth.replace('Bearer ', ''))) {
            return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
          }
          const groupeId = resume[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          const accueil = accueils.get(groupeId) ?? {
            mot: null,
            messagesNonLus: 0,
            photos: photosGalerie.get(groupeId)?.length ?? 0,
            nouvellesPhotos: 0,
          };
          if (resume[2] === 'accueil') return Promise.resolve(reponse(200, accueil));
          if (resume[2] === 'vu') {
            const { quoi } = JSON.parse(init?.body as string) as VuGroupe;
            vusRecus.push([groupeId, quoi]);
            accueils.set(groupeId, {
              ...accueil,
              [quoi === 'messages' ? 'messagesNonLus' : 'nouvellesPhotos']: 0,
            });
            return Promise.resolve(reponse(204));
          }
          const { mot } = JSON.parse(init?.body as string) as MotGroupe;
          motsRecus.push([groupeId, mot]);
          const change = { ...accueil, mot: mot.trim() || null };
          accueils.set(groupeId, change);
          return Promise.resolve(reponse(200, change));
        }
        const depart = /^\/groupes\/([^/]+)\/quitter$/.exec(chemin);
        if (depart && init?.method === 'POST') {
          if (!accesValides.has(auth.replace('Bearer ', ''))) {
            return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
          }
          const groupeId = depart[1] ?? '';
          if (!membres.has(groupeId)) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          departs.push(groupeId);
          membres.delete(groupeId);
          return Promise.resolve(reponse(204));
        }
        const retrait = /^\/groupes\/([^/]+)\/membres\/([^/]+)$/.exec(chemin);
        if (retrait && init?.method === 'DELETE') {
          if (!accesValides.has(auth.replace('Bearer ', ''))) {
            return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
          }
          const groupeId = retrait[1] ?? '';
          const cible = retrait[2] ?? '';
          const liste = membres.get(groupeId);
          if (!liste) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if (etat.pasAdmin) {
            return Promise.resolve(
              erreur(
                403,
                'ADMIN_REQUIS',
                'Seul l’administrateur du groupe peut faire cette action.',
              ),
            );
          }
          if (!liste.some((m) => m.utilisateurId === cible)) {
            return Promise.resolve(
              erreur(404, 'MEMBRE_INCONNU', 'Cette personne ne fait pas partie du groupe.'),
            );
          }
          membresRetires.push([groupeId, cible]);
          membres.set(
            groupeId,
            liste.filter((m) => m.utilisateurId !== cible),
          );
          return Promise.resolve(reponse(204));
        }
        const transfert = /^\/groupes\/([^/]+)\/admin$/.exec(chemin);
        if (transfert && init?.method === 'POST') {
          if (!accesValides.has(auth.replace('Bearer ', ''))) {
            return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
          }
          const groupeId = transfert[1] ?? '';
          const { utilisateurId: cible } = JSON.parse(init.body as string) as {
            utilisateurId: string;
          };
          const liste = membres.get(groupeId);
          if (!liste) {
            return Promise.resolve(erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'));
          }
          if (etat.pasAdmin) {
            return Promise.resolve(
              erreur(
                403,
                'ADMIN_REQUIS',
                'Seul l’administrateur du groupe peut faire cette action.',
              ),
            );
          }
          if (!liste.some((m) => m.utilisateurId === cible)) {
            return Promise.resolve(
              erreur(404, 'MEMBRE_INCONNU', 'Cette personne ne fait pas partie du groupe.'),
            );
          }
          transfertsAdmin.push([groupeId, cible]);
          membres.set(
            groupeId,
            liste.map((m) => ({ ...m, role: m.utilisateurId === cible ? 'ADMIN' : 'MEMBRE' })),
          );
          return Promise.resolve(reponse(204));
        }
        const action = /^\/groupes\/([^/]+)\/(invitation|membres)$/.exec(chemin);
        if (action) {
          if (!accesValides.has(auth.replace('Bearer ', ''))) {
            return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
          }
          const groupeId = action[1] ?? '';
          // Lecture des membres : ouverte à tout membre, administrateur ou non.
          if (action[2] === 'membres' && (init?.method ?? 'GET') === 'GET') {
            const liste = membres.get(groupeId);
            return Promise.resolve(
              liste
                ? reponse(200, [...liste])
                : erreur(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.'),
            );
          }
          if (etat.pasAdmin) {
            return Promise.resolve(
              erreur(
                403,
                'ADMIN_REQUIS',
                'Seul l’administrateur du groupe peut faire cette action.',
              ),
            );
          }
          if (action[2] === 'invitation') {
            liensCrees.push(groupeId);
            const code = `code-${String(liensCrees.length)}`;
            return Promise.resolve(
              reponse(201, {
                code,
                lien: `https://allonzy.exemple/invitation/${code}`,
                expireLe: '2027-01-02T12:00:00.000Z',
              }),
            );
          }
          const { pseudo } = JSON.parse(init?.body as string) as { pseudo: string };
          if (!pseudosExistants.has(pseudo.toLowerCase())) {
            return Promise.resolve(
              erreur(404, 'UTILISATEUR_INCONNU', 'Aucun compte ne porte ce pseudo.'),
            );
          }
          if (membresAjoutes.some(([g, p]) => g === groupeId && p === pseudo.toLowerCase())) {
            return Promise.resolve(
              erreur(409, 'DEJA_MEMBRE', 'Cette personne fait déjà partie du groupe.'),
            );
          }
          membresAjoutes.push([groupeId, pseudo.toLowerCase()]);
          membres.get(groupeId)?.push({ utilisateurId: `u-${pseudo}`, pseudo, role: 'MEMBRE' });
          return Promise.resolve(reponse(201, { utilisateurId: `u-${pseudo}`, pseudo }));
        }
        const invitation = /^\/invitations\/([^/]+)\/accepter$/.exec(chemin);
        if (invitation) {
          if (!accesValides.has(auth.replace('Bearer ', ''))) {
            return Promise.resolve(erreur(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
          }
          const issue = invitations.get(invitation[1] ?? '');
          if (!issue) {
            return Promise.resolve(
              erreur(404, 'INVITATION_INCONNUE', 'Ce lien d’invitation n’existe pas.'),
            );
          }
          return Promise.resolve(Array.isArray(issue) ? erreur(...issue) : reponse(200, issue));
        }
        return Promise.resolve(erreur(404, 'NON_TROUVE', 'Ressource introuvable.'));
      }
    }
  });

  return {
    fetch: fetchSimule,
    comptes,
    appareils,
    notificationsCoupees,
    accueils,
    vusRecus,
    motsRecus,
    jetonsValides,
    accesValides,
    get profil() {
      return etat.profil;
    },
    set profil(valeur) {
      etat.profil = valeur;
    },
    pseudosPris: etat.pseudosPris,
    get conditionsVersion() {
      return etat.conditionsVersion;
    },
    set conditionsVersion(valeur) {
      etat.conditionsVersion = valeur;
    },
    conditionsRecues,
    get comptesSupprimes() {
      return etat.comptesSupprimes;
    },
    set comptesSupprimes(valeur) {
      etat.comptesSupprimes = valeur;
    },
    get centresEnPanne() {
      return etat.centresEnPanne;
    },
    set centresEnPanne(valeur) {
      etat.centresEnPanne = valeur;
    },
    get suppressionEnPanne() {
      return etat.suppressionEnPanne;
    },
    set suppressionEnPanne(valeur) {
      etat.suppressionEnPanne = valeur;
    },
    get compteApple() {
      return etat.compteApple;
    },
    set compteApple(valeur) {
      etat.compteApple = valeur;
    },
    corpsSuppression,
    invitations,
    groupes,
    pseudosExistants,
    membresAjoutes,
    membresRetires,
    transfertsAdmin,
    departs,
    membres,
    liensCrees,
    depenses,
    depensesRecues,
    modificationsRecues,
    suppressions,
    soldes,
    remboursementsRecus,
    get pasAdmin() {
      return etat.pasAdmin;
    },
    set pasAdmin(valeur) {
      etat.pasAdmin = valeur;
    },
    messages,
    messagesRecus,
    votesRecus,
    messagesSupprimes,
    propositions,
    propositionsRecues,
    activites,
    activitesRecues,
    lieux,
    recherchesLieux,
    get adressePoint() {
      return etat.adressePoint;
    },
    set adressePoint(valeur) {
      etat.adressePoint = valeur;
    },
    cartes,
    trajets,
    disponibilites,
    disponibilitesRecues,
    disponibilitesRetirees,
    elementsListe,
    elementsPersonnels,
    get refusAjoutElement() {
      return etat.refusAjoutElement;
    },
    set refusAjoutElement(valeur) {
      etat.refusAjoutElement = valeur;
    },
    get refusCocheElement() {
      return etat.refusCocheElement;
    },
    set refusCocheElement(valeur) {
      etat.refusCocheElement = valeur;
    },
    get refusRetraitElement() {
      return etat.refusRetraitElement;
    },
    set refusRetraitElement(valeur) {
      etat.refusRetraitElement = valeur;
    },
    propositionsSupprimees,
    activitesModifiees,
    activitesSupprimees,
    photosGalerie,
    suppressionsPhotos,
    photosAimees,
    depotsPhotos,
    ajoutsPhotos,
    get refusAjoutPhoto() {
      return etat.refusAjoutPhoto;
    },
    set refusAjoutPhoto(valeur) {
      etat.refusAjoutPhoto = valeur;
    },
    get aimeEnPanne() {
      return etat.aimeEnPanne;
    },
    set aimeEnPanne(valeur) {
      etat.aimeEnPanne = valeur;
    },
    get refusSuppressionPhotos() {
      return etat.refusSuppressionPhotos;
    },
    set refusSuppressionPhotos(valeur) {
      etat.refusSuppressionPhotos = valeur;
    },
    get remboursementRefuse() {
      return etat.remboursementRefuse;
    },
    set remboursementRefuse(valeur) {
      etat.remboursementRefuse = valeur;
    },
    get messagerieEnPanne() {
      return etat.messagerieEnPanne;
    },
    set messagerieEnPanne(valeur) {
      etat.messagerieEnPanne = valeur;
    },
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
