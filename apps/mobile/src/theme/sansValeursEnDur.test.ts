/// <reference types="node" />
import { describe, expect, it } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Critère de T12.3 : aucune couleur ni taille écrite en dur hors du module de thème.
 * Le test lit les sources des écrans et des composants et cherche les valeurs littérales.
 */
const racine = join(__dirname, '..');

function sources(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((entree) => {
    const chemin = join(dossier, entree.name);
    if (entree.isDirectory()) return entree.name === 'theme' ? [] : sources(chemin);
    return /\.tsx?$/.test(entree.name) && !/\.test\.tsx?$/.test(entree.name) ? [chemin] : [];
  });
}

// Limite assumée : couleurs nommées, opacités et props comme size={24} ne sont pas détectées.
// `minzoom` et `maxzoom` sont des niveaux de zoom du style de la carte, pas des tailles.
const couleurEnDur = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i;
const tailleEnDur =
  /\b(fontSize|lineHeight|padding\w*|margin\w*|border\w*(Radius|Width)|width|height|(min|max)(?!zoom)\w*|gap|top|bottom|left|right)\s*:\s*[1-9]/;

describe('Valeurs en dur', () => {
  it('les écrans et composants prennent couleurs et tailles dans le thème', () => {
    const fautes = sources(racine).flatMap((fichier) =>
      readFileSync(fichier, 'utf8')
        .split('\n')
        .map((ligne, i) => ({ ligne, numero: i + 1 }))
        .filter(({ ligne }) => couleurEnDur.test(ligne) || tailleEnDur.test(ligne))
        .map(
          ({ ligne, numero }) => `${relative(racine, fichier)}:${String(numero)} ${ligne.trim()}`,
        ),
    );

    expect(fautes).toEqual([]);
  });
});
