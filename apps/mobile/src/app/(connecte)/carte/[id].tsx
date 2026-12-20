import type { ElementSansPosition, PointCarte, RaisonSansPosition } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CarteTuiles, cleDuPoint } from '../../../carte/CarteTuiles';
import { Bouton, Carte, ElementListe, Ecran, EtatVide, Texte } from '../../../composants';
import { jourCalendrier } from '../../../dates';
import { EtatRequete, useCarte, useTirerPourRafraichir } from '../../../donnees';

const RAISONS: Record<RaisonSansPosition, string> = {
  'sans-lieu': 'Aucun lieu indiqué',
  introuvable: 'Lieu introuvable : précise-le (ville, adresse)',
  'en-attente': 'Localisation en cours : tire vers le bas pour rafraîchir',
};

const nature = (e: { source: PointCarte['source'] }) =>
  e.source === 'activite' ? 'Activité' : 'Proposition';

/** « Activité · sam. 3 avr. 2027 à 14:30 » ou « Proposition ». */
function quand(point: PointCarte): string {
  return point.date && point.heure
    ? `${nature(point)} · ${jourCalendrier(point.date)} à ${point.heure}`
    : nature(point);
}

/**
 * Carte du groupe (T10.1), ouverte depuis l'onglet Plus : un marqueur numéroté par activité du
 * calendrier ou proposition dont le lieu est localisé. Toucher un marqueur (ou sa ligne sous la
 * carte) affiche son détail. Les éléments sans lieu exploitable sont listés à part.
 */
export default function EcranCarte() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const carte = useCarte(id);
  const rafraichir = useTirerPourRafraichir(carte.refetch);
  const [selection, setSelection] = useState<string | null>(null);

  return (
    <Ecran rafraichir={rafraichir}>
      <Bouton
        libelle="‹ Plus"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Carte</Texte>
      <EtatRequete requete={carte}>
        {({ points, sansPosition }) => {
          const choisi = points.find((p) => cleDuPoint(p) === selection);
          return (
            <View>
              {points.length === 0 ? (
                <EtatVide
                  titre="Aucun lieu sur la carte"
                  message="Indique un lieu dans une activité ou une proposition pour la voir ici."
                />
              ) : (
                <View>
                  <CarteTuiles
                    points={points}
                    selection={selection}
                    onSelection={(p) => {
                      setSelection(cleDuPoint(p));
                    }}
                  />
                  {choisi ? <Detail point={choisi} /> : null}
                  <Texte variante="titreSection">Sur la carte</Texte>
                  {points.map((p, i) => (
                    <ElementListe
                      key={cleDuPoint(p)}
                      titre={`${String(i + 1)}. ${p.titre}`}
                      sousTitre={`${quand(p)} · ${p.lieu}`}
                      onPress={() => {
                        setSelection(cleDuPoint(p));
                      }}
                    />
                  ))}
                </View>
              )}
              {sansPosition.length > 0 ? <SansPosition elements={sansPosition} /> : null}
            </View>
          );
        }}
      </EtatRequete>
    </Ecran>
  );
}

function Detail({ point }: { point: PointCarte }) {
  return (
    <Carte>
      <Texte variante="titreCarte" accessibilityRole="header">
        {point.titre}
      </Texte>
      <Texte couleur="texteSecondaire">{quand(point)}</Texte>
      <Texte>{point.lieu}</Texte>
      {point.description ? <Texte>{point.description}</Texte> : null}
    </Carte>
  );
}

function SansPosition({ elements }: { elements: ElementSansPosition[] }) {
  return (
    <View>
      <Texte variante="titreSection">Pas sur la carte</Texte>
      {elements.map((e) => (
        <ElementListe
          key={`${e.source}-${e.id}`}
          titre={e.titre}
          sousTitre={`${nature(e)}${e.lieu ? ` · ${e.lieu}` : ''} — ${RAISONS[e.raison]}`}
        />
      ))}
    </View>
  );
}
