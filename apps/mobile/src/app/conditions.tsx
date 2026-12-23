import { CONDITIONS_UTILISATION } from '@allonzy/shared';

import { Ecran } from '../composants';
import { RetourLegal } from '../legal/RetourLegal';
import { TexteLegal } from '../legal/TexteLegal';

/**
 * Conditions d'utilisation (T15.8), ouvertes depuis l'accueil et depuis « Mon profil », avec ou
 * sans session. Même texte que la page publique servie par l'API (/conditions).
 */
export default function Conditions() {
  return (
    <Ecran>
      <RetourLegal />
      <TexteLegal titre="Conditions d’utilisation" document={CONDITIONS_UTILISATION} />
    </Ecran>
  );
}
