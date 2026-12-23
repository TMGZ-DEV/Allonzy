import type { Position } from '@allonzy/shared';
import type { ReactElement } from 'react';
import { View } from 'react-native';

import { Texte } from '../composants';
import { theme } from '../theme';
import type * as ModuleCarte from './CarteMapLibre';
import { carteDisponible } from './moduleNatif';

export interface MarqueurCarte {
  cle: string;
  position: Position;
  element: ReactElement;
}

export interface FondCarteProps {
  hauteur: number;
  /** Points à montrer au départ ; au moins un. */
  cadrage: readonly Position[];
  /** La vue est recadrée quand cette clé change. */
  cleCadrage: string;
  /** Annonce du bouton qui recadre la vue. */
  descriptionCadrer: string;
  /** Bandes du haut et du bas couvertes par le reste de l'écran : rien n'y est cadré. */
  sousTitre?: number;
  sousFiche?: number;
  /** Position touchée ; absent : toucher le fond ne fait rien. */
  onAppui?: (position: Position) => void;
  /** Centrés sur leur position ; le dernier passe au-dessus des autres. */
  marqueurs: readonly MarqueurCarte[];
  /** Tracés en pointillé, sous les marqueurs. */
  traces?: readonly (readonly Position[])[];
}

/**
 * Fond de carte aux couleurs d'Allonzy (US17), partagé par la carte des activités (T10.1) et le
 * choix d'un lieu (US21). Un message prend sa place si l'app installée ne sait pas l'afficher.
 */
export function FondCarte(props: FondCarteProps) {
  const cadre = {
    height: props.hauteur,
    backgroundColor: theme.couleurs.pierre,
    justifyContent: 'center',
    paddingHorizontal: theme.tailles.margeEcran,
  } as const;
  if (!carteDisponible()) {
    return (
      <View style={cadre}>
        <Texte variante="detail" style={{ textAlign: 'center' }}>
          La carte ne s’affiche pas dans cette version de l’app. Installe la dernière version
          d’Allonzy pour la voir.
        </Texte>
      </View>
    );
  }
  // Chargée ici seulement : importer MapLibre là où son module natif manque ferait planter l'app.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { CarteMapLibre } = require('./CarteMapLibre') as typeof ModuleCarte;
  return <CarteMapLibre {...props} />;
}
