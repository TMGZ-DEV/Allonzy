import type {
  Activite,
  ElementSansPosition,
  PointCarte,
  RaisonSansPosition,
  RaisonTrajetIncalcule,
  Trajet,
} from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { View } from 'react-native';

import { CarteActivites, cleDuPoint } from '../../../carte/CarteActivites';
import { formaterDistance, formaterDuree } from '../../../carte/format';
import {
  BoutonRond,
  ElementListe,
  Ecran,
  EnTetePage,
  EtatErreur,
  EtatVide,
  Icone,
  Retour,
  Texte,
  useHautEcran,
} from '../../../composants';
import { jourCalendrier, jourSemaine } from '../../../dates';
import {
  EtatRequete,
  messageErreur,
  useActivites,
  useCarte,
  useTirerPourRafraichir,
  useTrajets,
} from '../../../donnees';
import { theme } from '../../../theme';

const RAISONS: Record<RaisonSansPosition, string> = {
  'sans-lieu': 'lieu à préciser',
  introuvable: 'lieu introuvable',
  'en-attente': 'localisation en cours',
};

const RAISONS_TRAJET: Record<RaisonTrajetIncalcule, string> = {
  'lieu-manquant': 'lieu à préciser',
  'sans-itineraire': 'pas d’itinéraire',
  'en-attente': 'calcul en cours',
};

/** « 12,3 km · 25 min en voiture », « Même lieu » ou la raison de l'absence de calcul. */
function resumeTrajet(trajet: Trajet): string {
  if (!trajet.calcule) return RAISONS_TRAJET[trajet.raison];
  // Trace vide : l'API n'a rien demandé, les deux activités sont au même endroit.
  if (trajet.trace.length === 0) return 'Même lieu';
  return `${formaterDistance(trajet.distanceMetres)} · ${formaterDuree(trajet.dureeSecondes)} en voiture`;
}

/** « mer. 10:00 », ou « Proposition » pour une activité pas encore au calendrier. */
function quandCourt(e: { date?: string | null; heure?: string | null }): string {
  return e.date && e.heure ? `${jourSemaine(e.date)} ${e.heure}` : 'Proposition';
}

/**
 * Carte du groupe (T10.1, maquette « 23 »), ouverte depuis l'onglet Plus : un marqueur numéroté par
 * activité du calendrier ou proposition dont le lieu est localisé. Toucher un marqueur (ou sa ligne
 * sous la carte) l'affiche dans la fiche. Les trajets entre activités consécutives (T10.2) sont
 * tracés sur la carte et listés avec distance et durée. Les éléments sans lieu sont listés à part.
 */
export default function EcranCarte() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const carte = useCarte(id);
  const trajets = useTrajets(id);
  // Jour et heure des activités sans position, que la carte ne donne pas.
  const activites = useActivites(id).data?.activites;
  const { refetch: relireCarte } = carte;
  const { refetch: relireTrajets } = trajets;
  const rafraichir = useTirerPourRafraichir(
    useCallback(() => Promise.all([relireCarte(), relireTrajets()]), [relireCarte, relireTrajets]),
  );
  const listeTrajets = trajets.data?.trajets ?? [];
  const [selection, setSelection] = useState<string | null>(null);
  const points = carte.data?.points ?? [];
  // Le premier lieu est choisi d'office ; de même si le lieu choisi a disparu.
  const choisi = points.find((p) => cleDuPoint(p) === selection) ?? points[0];
  const choisir = (p: PointCarte) => {
    setSelection(cleDuPoint(p));
  };
  const retour = (
    <Retour
      libelle="Plus"
      fond={choisi ? 'fond' : 'pierre'}
      onPress={() => {
        router.back();
      }}
    />
  );

  return (
    <Ecran
      rafraichir={rafraichir}
      bandeau={
        choisi ? (
          <Bandeau retour={retour}>
            <CarteActivites
              points={points}
              selection={cleDuPoint(choisi)}
              onSelection={choisir}
              traces={listeTrajets.flatMap((t) =>
                t.calcule && t.trace.length > 1 ? [t.trace] : [],
              )}
            />
          </Bandeau>
        ) : undefined
      }
    >
      {choisi ? (
        <Fiche
          point={choisi}
          numero={points.indexOf(choisi) + 1}
          onAgenda={() => {
            router.navigate({
              pathname: '/groupes/[id]/agenda',
              params: { id, vue: choisi.date ? 'calendrier' : 'propositions' },
            });
          }}
        />
      ) : (
        <>
          {retour}
          <EnTetePage titre="Carte" />
        </>
      )}
      <EtatRequete requete={carte}>
        {({ sansPosition }) => (
          <>
            {choisi ? (
              <Section titre="Sur la carte">
                {points.map((p, i) => (
                  <ElementListe
                    key={cleDuPoint(p)}
                    hauteur="lieu"
                    titre={p.titre}
                    gauche={<Numero valeur={i + 1} choisi={p === choisi} />}
                    droite={<Precision>{quandCourt(p)}</Precision>}
                    onPress={() => {
                      choisir(p);
                    }}
                  />
                ))}
              </Section>
            ) : (
              <EtatVide
                titre="Aucun lieu sur la carte"
                message="Indique un lieu dans une activité ou une proposition pour la voir ici."
              />
            )}
            {listeTrajets.length > 0 ? (
              <Trajets trajets={listeTrajets} points={points} sansPosition={sansPosition} />
            ) : null}
            {trajets.isError && trajets.data === undefined ? (
              <Section titre="Trajets">
                <EtatErreur
                  message={`Trajets indisponibles : ${messageErreur(trajets.error)}`}
                  onReessayer={() => {
                    void relireTrajets();
                  }}
                />
              </Section>
            ) : null}
            {sansPosition.length > 0 ? (
              <SansPosition elements={sansPosition} activites={activites} />
            ) : null}
          </>
        )}
      </EtatRequete>
    </Ecran>
  );
}

/** Carte pleine largeur, avec le bouton de retour et le titre posés dessus. */
function Bandeau({ retour, children }: { retour: ReactNode; children: ReactNode }) {
  const haut = useHautEcran();
  return (
    <View>
      {children}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: haut,
          left: theme.tailles.margeEcran,
          right: theme.tailles.margeEcran,
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        {retour}
        <View
          style={{
            minHeight: theme.tailles.zoneTactile,
            justifyContent: 'center',
            paddingHorizontal: theme.espacements.e14,
            borderRadius: theme.rayons.bouton,
            backgroundColor: theme.couleurs.fond,
          }}
        >
          <Texte variante="enseigne" accessibilityRole="header">
            Carte
          </Texte>
        </View>
      </View>
    </View>
  );
}

/** Lieu choisi : numéro, titre, lieu, jour et heure, et le bouton vers l'agenda. */
function Fiche({
  point,
  numero,
  onAgenda,
}: {
  point: PointCarte;
  numero: number;
  onAgenda: () => void;
}) {
  const quand =
    point.date && point.heure ? `${jourCalendrier(point.date)}, ${point.heure}` : 'Proposition';
  return (
    <View
      testID="fiche-lieu"
      style={{
        // Remonte sur la carte, écart entre les blocs de la page compris.
        marginTop: theme.tailles.remonteeFiche - theme.espacements.e12,
        paddingVertical: theme.espacements.e12,
        paddingHorizontal: theme.espacements.e14,
        borderRadius: theme.rayons.liste,
        backgroundColor: theme.couleurs.blanc,
        boxShadow: theme.ombres.fiche,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.espacements.e12,
      }}
    >
      <Numero valeur={numero} choisi grand />
      <View style={{ flex: 1 }}>
        <Texte variante="boutonGrand">{point.titre}</Texte>
        <Texte variante="detail" couleur="texteSecondaire">
          {`${point.lieu} · ${quand}`}
        </Texte>
      </View>
      <BoutonRond
        icone="fleche"
        annonce={`Voir ${point.titre} dans l’agenda`}
        fond="encre"
        couleur="blanc"
        onPress={onAgenda}
      />
    </View>
  );
}

/** Numéro d'un lieu, dans la couleur de son marqueur. */
function Numero({
  valeur,
  choisi,
  grand = false,
}: {
  valeur: number;
  choisi: boolean;
  grand?: boolean;
}) {
  const cote = theme.tailles[grand ? 'marqueurChoisi' : 'numeroEtape'];
  return (
    <View
      style={{
        width: cote,
        height: cote,
        borderRadius: theme.rayons.rond,
        backgroundColor: theme.couleurs[choisi ? 'corail' : 'encre'],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Texte
        variante={grand ? 'corpsFort' : 'detailFort'}
        couleur={choisi ? 'encre' : 'jaune'}
        maxFontSizeMultiplier={1}
      >
        {String(valeur)}
      </Texte>
    </View>
  );
}

/** Précision à droite d'une ligne ; elle passe à la ligne plutôt que d'écraser le titre. */
function Precision({ children }: { children: string }) {
  return (
    <Texte
      variante="detail"
      couleur="texteSecondaire"
      style={{ maxWidth: '60%', textAlign: 'right' }}
    >
      {children}
    </Texte>
  );
}

function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <View>
      <View style={{ paddingBottom: theme.espacements.e6 }}>
        <Texte variante="titreSousSection" accessibilityRole="header">
          {titre}
        </Texte>
      </View>
      {children}
    </View>
  );
}

/** Trajets entre activités consécutives du calendrier (T10.2), estimés en voiture : « 1 → 2 ». */
function Trajets({
  trajets,
  points,
  sansPosition,
}: {
  trajets: Trajet[];
  points: PointCarte[];
  sansPosition: ElementSansPosition[];
}) {
  /** Numéro de l'activité sur la carte, ou son titre si elle n'y est pas. */
  const etape = (id: string) => {
    const rang = points.findIndex((p) => p.source === 'activite' && p.id === id);
    if (rang !== -1) return String(rang + 1);
    return sansPosition.find((e) => e.source === 'activite' && e.id === id)?.titre ?? 'Activité';
  };
  return (
    <Section titre="Trajets">
      {trajets.map((t) => (
        <ElementListe
          key={`${t.depuisId}-${t.versId}`}
          hauteur="trajet"
          titre={`${etape(t.depuisId)} → ${etape(t.versId)}`}
          gauche={
            <View style={{ marginHorizontal: theme.espacements.e3 }}>
              <Icone nom="voiture" />
            </View>
          }
          droite={<Precision>{resumeTrajet(t)}</Precision>}
        />
      ))}
    </Section>
  );
}

function SansPosition({
  elements,
  activites = [],
}: {
  elements: ElementSansPosition[];
  activites?: Activite[];
}) {
  return (
    <Section titre="Pas sur la carte">
      {elements.map((e) => {
        const activite = e.source === 'activite' ? activites.find((a) => a.id === e.id) : undefined;
        const quand =
          e.source === 'activite' && !activite ? '' : `${quandCourt(activite ?? {})} · `;
        return (
          <ElementListe
            key={`${e.source}-${e.id}`}
            hauteur="lieu"
            titre={e.titre}
            droite={<Precision>{`${quand}${RAISONS[e.raison]}`}</Precision>}
          />
        );
      })}
    </Section>
  );
}
