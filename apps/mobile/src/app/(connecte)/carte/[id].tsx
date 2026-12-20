import type {
  ElementSansPosition,
  PointCarte,
  RaisonSansPosition,
  RaisonTrajetIncalcule,
  Trajet,
} from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { CarteTuiles, cleDuPoint } from '../../../carte/CarteTuiles';
import { formaterDistance, formaterDuree } from '../../../carte/format';
import {
  Bouton,
  Carte,
  ElementListe,
  Ecran,
  EtatErreur,
  EtatVide,
  Texte,
} from '../../../composants';
import { jourCalendrier } from '../../../dates';
import {
  EtatRequete,
  messageErreur,
  useCarte,
  useTirerPourRafraichir,
  useTrajets,
} from '../../../donnees';

const RAISONS: Record<RaisonSansPosition, string> = {
  'sans-lieu': 'Aucun lieu indiqué',
  introuvable: 'Lieu introuvable : précise-le (ville, adresse)',
  'en-attente': 'Localisation en cours : tire vers le bas pour rafraîchir',
};

const RAISONS_TRAJET: Record<RaisonTrajetIncalcule, string> = {
  'lieu-manquant': 'Trajet non calculé : un des deux lieux n’est pas sur la carte',
  'sans-itineraire': 'Aucun itinéraire par la route entre ces deux lieux',
  'en-attente': 'Trajet en cours de calcul : tire vers le bas pour rafraîchir',
};

/** « 12,3 km · 25 min en voiture », « Même lieu » ou la raison de l'absence de calcul. */
function resumeTrajet(trajet: Trajet): string {
  if (!trajet.calcule) return RAISONS_TRAJET[trajet.raison];
  // Trace vide : l'API n'a rien demandé, les deux activités sont au même endroit.
  if (trajet.trace.length === 0) return 'Même lieu';
  return `${formaterDistance(trajet.distanceMetres)} · ${formaterDuree(trajet.dureeSecondes)} en voiture`;
}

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
 * carte) affiche son détail. Les trajets entre activités consécutives du calendrier (T10.2) sont
 * tracés sur la carte et listés avec distance et durée. Les éléments sans lieu sont listés à part.
 */
export default function EcranCarte() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const carte = useCarte(id);
  const trajets = useTrajets(id);
  const { refetch: relireCarte } = carte;
  const { refetch: relireTrajets } = trajets;
  const rafraichir = useTirerPourRafraichir(
    useCallback(() => Promise.all([relireCarte(), relireTrajets()]), [relireCarte, relireTrajets]),
  );
  const listeTrajets = trajets.data?.trajets ?? [];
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
                    traces={listeTrajets.flatMap((t) =>
                      t.calcule && t.trace.length > 1 ? [t.trace] : [],
                    )}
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
              {listeTrajets.length > 0 ? (
                <Trajets
                  trajets={listeTrajets}
                  titres={
                    new Map(
                      [...points, ...sansPosition].map((e) => [`${e.source}-${e.id}`, e.titre]),
                    )
                  }
                />
              ) : null}
              {trajets.isError && trajets.data === undefined ? (
                <View>
                  <Texte variante="titreSection">Trajets</Texte>
                  <EtatErreur
                    message={`Trajets indisponibles : ${messageErreur(trajets.error)}`}
                    onReessayer={() => {
                      void relireTrajets();
                    }}
                  />
                </View>
              ) : null}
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

/** Trajets entre activités consécutives du calendrier (T10.2), estimés en voiture. */
function Trajets({ trajets, titres }: { trajets: Trajet[]; titres: Map<string, string> }) {
  const titre = (id: string) => titres.get(`activite-${id}`) ?? 'Activité';
  return (
    <View>
      <Texte variante="titreSection">Trajets</Texte>
      {trajets.map((t) => (
        <ElementListe
          key={`${t.depuisId}-${t.versId}`}
          titre={`${titre(t.depuisId)} → ${titre(t.versId)}`}
          sousTitre={resumeTrajet(t)}
        />
      ))}
    </View>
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
