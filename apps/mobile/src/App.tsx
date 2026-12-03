import { NOM_APPLICATION, decrireApplication } from '@allonzy/shared';

import configuration from '../app.json';
import { Chargement, Ecran, Texte } from './composants';
import { DemoComposants } from './ecrans/DemoComposants';
import { usePolices } from './theme';

const description = decrireApplication({
  nom: NOM_APPLICATION,
  version: configuration.expo.version,
});

/**
 * Racine de l'application. En développement, elle affiche le catalogue des composants
 * (T12.3) ; la navigation viendra avec T12.4.
 */
export default function App() {
  const policesPretes = usePolices();

  return (
    <Ecran>
      {!policesPretes ? (
        <Chargement />
      ) : __DEV__ ? (
        <DemoComposants entete={description} />
      ) : (
        <Texte>{description}</Texte>
      )}
    </Ecran>
  );
}
