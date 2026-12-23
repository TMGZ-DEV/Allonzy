import { POLITIQUE_CONFIDENTIALITE } from '@allonzy/shared';

import { Ecran } from '../composants';
import { RetourLegal } from '../legal/RetourLegal';
import { TexteLegal } from '../legal/TexteLegal';

/**
 * Politique de confidentialité (T15.7), ouverte depuis l'accueil et depuis « Mon profil », avec
 * ou sans session. Même texte que la page publique servie par l'API (/confidentialite).
 */
export default function Confidentialite() {
  return (
    <Ecran>
      <RetourLegal />
      <TexteLegal titre="Politique de confidentialité" document={POLITIQUE_CONFIDENTIALITE} />
    </Ecran>
  );
}
