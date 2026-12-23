// Contenu des voyages de démonstration : ceux de la maquette (Lisbonne, ski, Bretagne) et des
// voyages terminés inventés. Aucune photo : la galerie reste vide jusqu'aux premières vraies photos.

/** Personnes d'un voyage : les quatre amis fictifs et le compte réel (« moi »). */
export type Qui = 'lea' | 'hugo' | 'ines' | 'karim' | 'moi';

export const TOUS: readonly Qui[] = ['lea', 'hugo', 'ines', 'karim', 'moi'];

/** Amis fictifs : adresses en .test et aucun mot de passe, personne ne peut s'y connecter. */
export const AMIS = {
  lea: { pseudo: 'Léa', prenom: 'Léa', email: 'lea@voyages.test' },
  hugo: { pseudo: 'Hugo', prenom: 'Hugo', email: 'hugo@voyages.test' },
  ines: { pseudo: 'Inès', prenom: 'Inès', email: 'ines@voyages.test' },
  karim: { pseudo: 'Karim', prenom: 'Karim', email: 'karim@voyages.test' },
} as const satisfies Record<Exclude<Qui, 'moi'>, { pseudo: string; prenom: string; email: string }>;

export interface VoyageDemo {
  /** Identifiant fixe : il fait reconnaître le voyage d'un lancement à l'autre. */
  id: string;
  nom: string;
  paysCode: string;
  ville: string;
  debut: string;
  fin: string;
  mot?: string;
  admin: Qui;
  membres: readonly Qui[];
  /** Payées par `par` et partagées entre tous les membres, montant en euros. */
  depenses: readonly { titre: string; euros: number; par: Qui; date: string }[];
  /** Voyage terminé : les comptes sont soldés par des remboursements. */
  solde?: boolean;
  /** Dans l'ordre de la conversation. */
  messages?: readonly { de: Qui; texte: string; sondage?: readonly (readonly [string, Qui[]])[] }[];
  /** Derniers messages que « moi » n'a pas encore lus. */
  nonLus?: number;
  propositions?: readonly { titre: string; lieu: string; description: string; par: Qui }[];
  activites?: readonly { date: string; heure: string; titre: string; lieu?: string; par: Qui }[];
  liste?: readonly { libelle: string; faitPar?: Qui }[];
  disponibilites?: readonly { de: Qui; debut: string; fin: string }[];
}

const id = (rang: number) => `da000000-0000-4000-8000-${String(rang).padStart(12, '0')}`;

export const VOYAGES: readonly VoyageDemo[] = [
  {
    id: id(1),
    nom: 'Lisbonne entre potes',
    paysCode: 'PT',
    ville: 'Lisbonne',
    debut: '2027-04-12',
    fin: '2027-04-19',
    admin: 'moi',
    membres: TOUS,
    depenses: [
      { titre: 'Appartement à Alfama', euros: 780, par: 'lea', date: '2027-03-02' },
      { titre: 'Location de voiture', euros: 230, par: 'moi', date: '2027-03-28' },
      { titre: 'Courses du premier soir', euros: 64.5, par: 'hugo', date: '2027-04-12' },
      { titre: 'Restaurant à Alfama', euros: 105, par: 'ines', date: '2027-04-13' },
      { titre: 'Billets pour Belém', euros: 60.5, par: 'moi', date: '2027-04-14' },
    ],
    messages: [
      { de: 'lea', texte: 'J’ai trouvé un resto à Alfama pour samedi !' },
      { de: 'moi', texte: 'Trop bien, on réserve pour 5 ?' },
      {
        de: 'ines',
        texte: 'On mange où samedi ?',
        sondage: [
          ['Tasca à Alfama', ['lea', 'ines', 'moi']],
          ['Marché couvert', ['hugo']],
          ['Pique-nique au miradouro', ['karim']],
        ],
      },
      { de: 'karim', texte: 'La tasca me va aussi' },
      { de: 'hugo', texte: 'Le tram 28 passe juste devant l’appart !' },
      { de: 'lea', texte: 'C’est réservé pour samedi, 20 h !' },
    ],
    nonLus: 3,
    propositions: [
      {
        titre: 'Journée à Sintra',
        lieu: 'Sintra',
        description: 'Train depuis Rossio, palais et balade en forêt.',
        par: 'ines',
      },
      {
        titre: 'Coucher de soleil au miradouro',
        lieu: 'Miradouro da Senhora do Monte',
        description: 'On monte avec de quoi grignoter, vue sur toute la ville.',
        par: 'hugo',
      },
    ],
    activites: [
      { date: '2027-04-14', heure: '10:00', titre: 'Visite de Belém', lieu: 'Belém', par: 'lea' },
      { date: '2027-04-14', heure: '20:00', titre: 'Dîner à Alfama', lieu: 'Alfama', par: 'ines' },
      {
        date: '2027-04-15',
        heure: '09:30',
        titre: 'Tram 28 et azulejos',
        lieu: 'Graça',
        par: 'moi',
      },
      { date: '2027-04-15', heure: '19:00', titre: 'Soirée fado', par: 'karim' },
    ],
    liste: [
      { libelle: 'Crème solaire' },
      { libelle: 'Adaptateur pour la voiture' },
      { libelle: 'Réserver le train pour Sintra', faitPar: 'ines' },
    ],
    disponibilites: [
      { de: 'lea', debut: '2027-04-10', fin: '2027-04-20' },
      { de: 'hugo', debut: '2027-04-12', fin: '2027-04-19' },
      { de: 'ines', debut: '2027-04-11', fin: '2027-04-19' },
      { de: 'karim', debut: '2027-04-12', fin: '2027-04-25' },
      { de: 'moi', debut: '2027-04-12', fin: '2027-04-19' },
    ],
  },
  {
    id: id(2),
    nom: 'Week-end ski',
    paysCode: 'FR',
    ville: 'Les Arcs',
    debut: '2027-01-15',
    fin: '2027-01-17',
    admin: 'lea',
    membres: ['lea', 'hugo', 'moi'],
    depenses: [
      { titre: 'Chalet', euros: 420, par: 'lea', date: '2026-12-05' },
      { titre: 'Forfaits', euros: 294, par: 'moi', date: '2026-12-12' },
    ],
    messages: [
      { de: 'hugo', texte: 'Quelqu’un a un casque en trop ?' },
      { de: 'lea', texte: 'Oui, je te le garde' },
    ],
    activites: [
      { date: '2027-01-15', heure: '18:00', titre: 'Arrivée au chalet', par: 'lea' },
      { date: '2027-01-16', heure: '09:00', titre: 'Première descente', par: 'hugo' },
    ],
    liste: [{ libelle: 'Louer les skis' }, { libelle: 'Raclette', faitPar: 'hugo' }],
  },
  {
    id: id(3),
    nom: 'Road trip Bretagne',
    paysCode: 'FR',
    ville: 'Bretagne',
    debut: '2026-08-03',
    fin: '2026-08-10',
    admin: 'moi',
    membres: ['lea', 'hugo', 'karim', 'moi'],
    depenses: [
      { titre: 'Location du van', euros: 560, par: 'moi', date: '2026-08-03' },
      { titre: 'Essence', euros: 118.4, par: 'karim', date: '2026-08-05' },
      { titre: 'Crêperie à Quimper', euros: 74, par: 'lea', date: '2026-08-06' },
      { titre: 'Camping de Crozon', euros: 96, par: 'hugo', date: '2026-08-07' },
    ],
    solde: true,
    messages: [{ de: 'karim', texte: 'On repart quand vous voulez !' }],
  },
  {
    id: id(4),
    nom: 'Barcelone au printemps',
    paysCode: 'ES',
    ville: 'Barcelone',
    debut: '2026-05-14',
    fin: '2026-05-17',
    admin: 'ines',
    membres: ['ines', 'lea', 'moi'],
    depenses: [
      { titre: 'Auberge', euros: 243, par: 'ines', date: '2026-05-14' },
      { titre: 'Tapas à Gràcia', euros: 67.5, par: 'moi', date: '2026-05-15' },
      { titre: 'Sagrada Família', euros: 78, par: 'lea', date: '2026-05-16' },
    ],
    solde: true,
    messages: [{ de: 'ines', texte: 'Merci pour ce week-end !' }],
  },
  {
    id: id(5),
    nom: 'Week-end à Lyon',
    paysCode: 'FR',
    ville: 'Lyon',
    debut: '2026-02-06',
    fin: '2026-02-08',
    admin: 'karim',
    membres: ['karim', 'hugo', 'moi'],
    depenses: [
      { titre: 'Appartement', euros: 186, par: 'karim', date: '2026-02-06' },
      { titre: 'Bouchon lyonnais', euros: 93, par: 'hugo', date: '2026-02-07' },
    ],
    solde: true,
    messages: [{ de: 'hugo', texte: 'Le bouchon, à refaire' }],
  },
  {
    id: id(6),
    nom: 'Rome en automne',
    paysCode: 'IT',
    ville: 'Rome',
    debut: '2025-10-18',
    fin: '2025-10-22',
    admin: 'lea',
    membres: TOUS,
    depenses: [
      { titre: 'Appartement au Trastevere', euros: 640, par: 'lea', date: '2025-10-18' },
      { titre: 'Colisée', euros: 90, par: 'moi', date: '2025-10-19' },
      { titre: 'Pizzas', euros: 71.5, par: 'karim', date: '2025-10-20' },
    ],
    solde: true,
    messages: [{ de: 'lea', texte: 'Les glaces me manquent déjà' }],
  },
  {
    id: id(7),
    nom: 'Camping en Ardèche',
    paysCode: 'FR',
    ville: 'Ardèche',
    debut: '2025-07-12',
    fin: '2025-07-19',
    admin: 'hugo',
    membres: ['hugo', 'ines', 'karim', 'moi'],
    depenses: [
      { titre: 'Emplacement', euros: 224, par: 'hugo', date: '2025-07-12' },
      { titre: 'Canoës', euros: 120, par: 'moi', date: '2025-07-15' },
    ],
    solde: true,
    messages: [{ de: 'ines', texte: 'Plus jamais de canoë avec Karim' }],
  },
  {
    id: id(8),
    nom: 'Nouvel an à Bruxelles',
    paysCode: 'BE',
    ville: 'Bruxelles',
    debut: '2024-12-30',
    fin: '2025-01-02',
    admin: 'moi',
    membres: ['lea', 'ines', 'moi'],
    depenses: [
      { titre: 'Hôtel', euros: 312, par: 'moi', date: '2024-12-30' },
      { titre: 'Réveillon', euros: 135, par: 'ines', date: '2024-12-31' },
    ],
    solde: true,
    messages: [{ de: 'lea', texte: 'Bonne année à tous !' }],
  },
  {
    id: id(9),
    nom: 'Annecy à vélo',
    paysCode: 'FR',
    ville: 'Annecy',
    debut: '2024-09-13',
    fin: '2024-09-15',
    admin: 'hugo',
    membres: ['hugo', 'karim', 'moi'],
    depenses: [
      { titre: 'Location des vélos', euros: 105, par: 'hugo', date: '2024-09-13' },
      { titre: 'Refuge', euros: 129, par: 'karim', date: '2024-09-14' },
    ],
    solde: true,
    messages: [{ de: 'karim', texte: 'Le tour du lac, c’est fait !' }],
  },
];
