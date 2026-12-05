// Modèles des e-mails, en français, en texte et en HTML simple. Aucun lien de suivi :
// pas d'image (pixel), pas de redirection, seul le lien d'action fourni par l'API.
import type { Email } from './expediteur';

function echapperHtml(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Lien d'action admis : http(s) uniquement (pas de `javascript:` ni de schéma inattendu). */
function verifierLien(lien: string): string {
  let url: URL;
  try {
    url = new URL(lien);
  } catch {
    // Erreur sans l'entrée : le lien porte un jeton à usage unique.
    throw new Error('lien d’e-mail invalide');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('lien d’e-mail en http(s) uniquement');
  }
  return url.href;
}

interface Contenu {
  sujet: string;
  salutation: string;
  paragraphes: string[];
  bouton: string;
  lien: string;
  fin: string;
}

function composer(a: string, contenu: Contenu): Email {
  const lien = verifierLien(contenu.lien);
  const texte = [
    contenu.salutation,
    '',
    ...contenu.paragraphes.flatMap((p) => [p, '']),
    `${contenu.bouton} : ${lien}`,
    '',
    contenu.fin,
    '',
    'L’équipe Allonzy',
  ].join('\n');
  const html = [
    '<!doctype html>',
    '<html lang="fr"><body style="font-family:sans-serif;line-height:1.5;color:#1f2933">',
    `<p>${echapperHtml(contenu.salutation)}</p>`,
    ...contenu.paragraphes.map((p) => `<p>${echapperHtml(p)}</p>`),
    `<p><a href="${echapperHtml(lien)}">${echapperHtml(contenu.bouton)}</a></p>`,
    `<p>Si le lien ne s’ouvre pas, copie cette adresse dans ton navigateur :<br>${echapperHtml(lien)}</p>`,
    `<p>${echapperHtml(contenu.fin)}</p>`,
    '<p>L’équipe Allonzy</p>',
    '</body></html>',
  ].join('\n');
  return { a, sujet: contenu.sujet, texte, html };
}

function salutation(prenom?: string): string {
  // Une ligne, 50 caractères au plus : un prénom ne doit pas pouvoir imiter le corps du message.
  const propre = prenom
    ?.replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .trim()
    .slice(0, 50);
  return propre ? `Bonjour ${propre},` : 'Bonjour,';
}

/** Vérification de l'adresse e-mail d'un compte. */
export function emailVerificationAdresse(params: {
  a: string;
  prenom?: string;
  lien: string;
  dureeHeures: number;
}): Email {
  return composer(params.a, {
    sujet: 'Confirme ton adresse e-mail',
    salutation: salutation(params.prenom),
    paragraphes: [
      'Pour finir de créer ton compte Allonzy, confirme ton adresse e-mail.',
      `Ce lien est valable ${String(params.dureeHeures)} h.`,
    ],
    bouton: 'Confirmer mon adresse',
    lien: params.lien,
    fin: 'Tu n’as pas créé de compte ? Ignore cet e-mail.',
  });
}

/** Réinitialisation du mot de passe. */
export function emailReinitialisationMotDePasse(params: {
  a: string;
  prenom?: string;
  lien: string;
  dureeMinutes: number;
}): Email {
  return composer(params.a, {
    sujet: 'Réinitialise ton mot de passe',
    salutation: salutation(params.prenom),
    paragraphes: [
      'Tu as demandé à changer le mot de passe de ton compte Allonzy.',
      `Ce lien est valable ${String(params.dureeMinutes)} min et ne sert qu’une fois.`,
    ],
    bouton: 'Choisir un nouveau mot de passe',
    lien: params.lien,
    fin: 'Ce n’est pas toi ? Ignore cet e-mail : ton mot de passe ne change pas.',
  });
}
