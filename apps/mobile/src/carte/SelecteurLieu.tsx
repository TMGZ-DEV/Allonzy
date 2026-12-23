import {
  LIEU_ACTIVITE_MAX,
  type LieuTrouve,
  type Position,
  RECHERCHE_LIEU_MAX,
} from '@allonzy/shared';
import { useEffect, useState } from 'react';
import { Keyboard, ScrollView, useWindowDimensions, View } from 'react-native';

import {
  Bouton,
  BoutonsFeuille,
  ChampSaisie,
  Chargement,
  Feuille,
  Icone,
  Lien,
  Menu,
  Texte,
} from '../composants';
import { messageErreur, useAdresse, useCadrageLieu, useChercherLieux } from '../donnees';
import { theme } from '../theme';
import { FondCarte } from './FondCarte';

/** Part de l'écran laissée à la carte : le reste de la feuille tient sur un petit téléphone. */
const PART_CARTE = 0.35;
/** Terres habitées, quand ni le lieu, ni la ville, ni le pays du groupe n'ont pu être localisés. */
const MONDE: readonly Position[] = [
  { latitude: -55, longitude: -170 },
  { latitude: 70, longitude: 170 },
];

export interface SelecteurLieuProps {
  groupeId: string;
  /** Lieu déjà saisi : la carte s'ouvre dessus. */
  initial: { lieu: string; position: Position | null };
  onFermer: () => void;
  onChoisir: (choisi: { lieu: string; position: Position }) => void;
}

/**
 * Choix d'un lieu (US21), dans une feuille : chercher une adresse ou toucher la carte pour poser le
 * point, puis vérifier son nom. La recherche ne part qu'au bouton : le service d'OpenStreetMap
 * interdit les suggestions à chaque lettre.
 */
export function SelecteurLieu({ groupeId, initial, onFermer, onChoisir }: SelecteurLieuProps) {
  const [point, setPoint] = useState(initial.position);
  /** Nom écrit ou venu de la recherche ; null : l'adresse du point touché le remplit. */
  const [nom, setNom] = useState<string | null>(initial.position ? initial.lieu : null);
  const [erreurNom, setErreurNom] = useState<string>();
  const [recherche, setRecherche] = useState('');
  const [choisi, setChoisi] = useState<LieuTrouve | null>(null);
  const [listeOuverte, setListeOuverte] = useState(false);

  const depart = useCadrageLieu(groupeId, initial.lieu, initial.position === null);
  const lieux = useChercherLieux(groupeId);
  const adresse = useAdresse(groupeId, nom === null ? point : null);
  const clavier = useClavierOuvert();
  const hauteurEcran = useWindowDimensions().height;
  const hauteurCarte = Math.min(theme.tailles.hauteurCarte, Math.round(hauteurEcran * PART_CARTE));

  const cadrage =
    choisi?.emprise ?? (initial.position ? [initial.position] : (depart.data ?? MONDE));
  const nomAffiche = nom ?? adresse.data?.libelle ?? '';
  const trouves = lieux.data?.lieux ?? [];

  function chercher() {
    const texte = recherche.trim();
    if (texte === '') return;
    Keyboard.dismiss();
    setListeOuverte(false);
    lieux.mutate(texte, {
      onSuccess: (resultat) => {
        setListeOuverte(resultat.lieux.length > 0);
      },
    });
  }

  function choisirResultat(lieu: LieuTrouve) {
    setChoisi(lieu);
    setPoint(lieu.position);
    setNom(lieu.libelle);
    setErreurNom(undefined);
    setListeOuverte(false);
  }

  function valider() {
    if (!point) return;
    const lieu = nomAffiche.trim();
    if (lieu === '') {
      setErreurNom('Donne un nom à ce lieu');
      return;
    }
    onChoisir({ lieu, position: point });
  }

  const erreurRecherche = lieux.isError
    ? messageErreur(lieux.error)
    : lieux.isSuccess && trouves.length === 0
      ? 'Aucun lieu trouvé. Essaie autrement, ou touche la carte.'
      : undefined;

  return (
    <Feuille visible onFermer={onFermer} titre="Choisir un lieu">
      <ChampSaisie
        libelle="Chercher une adresse"
        value={recherche}
        onChangeText={setRecherche}
        onSubmitEditing={chercher}
        returnKeyType="search"
        placeholder="Musée, rue, quartier…"
        erreur={erreurRecherche}
        maxLength={RECHERCHE_LIEU_MAX}
      />
      <Bouton
        libelle="Chercher"
        icone="loupe"
        variante="contour"
        taille="petit"
        chargement={lieux.isPending}
        desactive={recherche.trim() === ''}
        onPress={chercher}
      />
      {listeOuverte ? (
        <>
          {/* La liste défile dans la place de la carte : la feuille ne dépasse pas l'écran. */}
          <ScrollView style={{ maxHeight: hauteurCarte, flexGrow: 0 }}>
            <Menu
              entrees={trouves.map((lieu) => ({
                libelle: lieu.libelle,
                icone: 'epingle',
                onPress: () => {
                  choisirResultat(lieu);
                },
              }))}
            />
          </ScrollView>
          <Lien
            libelle="Revenir à la carte"
            onPress={() => {
              setListeOuverte(false);
            }}
          />
        </>
      ) : null}
      {/* Masquée sans être démontée : la carte garde sa vue quand le clavier prend sa place. */}
      <View
        style={{
          display: listeOuverte || clavier ? 'none' : 'flex',
          borderRadius: theme.rayons.liste,
          overflow: 'hidden',
        }}
      >
        {!choisi && initial.position === null && depart.isPending ? (
          <Chargement />
        ) : (
          <FondCarte
            hauteur={hauteurCarte}
            cadrage={cadrage}
            cleCadrage={cadrage
              .map((p) => `${String(p.latitude)},${String(p.longitude)}`)
              .join('|')}
            descriptionCadrer="Recadrer la carte"
            onAppui={(position) => {
              setPoint(position);
              setNom(null);
              setErreurNom(undefined);
            }}
          >
            {(placer) => (point ? <Marqueur {...placer(point)} /> : null)}
          </FondCarte>
        )}
      </View>
      {listeOuverte ? null : point ? (
        <ChampSaisie
          libelle="Nom du lieu"
          value={nomAffiche}
          onChangeText={(texte) => {
            setNom(texte);
            setErreurNom(undefined);
          }}
          placeholder={adresse.isFetching ? 'Recherche de l’adresse…' : 'Écris le nom du lieu'}
          erreur={erreurNom}
          maxLength={LIEU_ACTIVITE_MAX}
        />
      ) : (
        <Texte variante="detail" couleur="texteSecondaire">
          Touche la carte pour poser le point.
        </Texte>
      )}
      <BoutonsFeuille>
        <Bouton libelle="Annuler" variante="neutre" onPress={onFermer} style={{ flex: 1 }} />
        <Bouton
          libelle="Utiliser ce lieu"
          desactive={!point}
          onPress={valider}
          style={{ flex: 1 }}
        />
      </BoutonsFeuille>
    </Feuille>
  );
}

/** Point choisi : le marqueur corail de la carte des activités, avec une épingle. */
function Marqueur({ x, y }: { x: number; y: number }) {
  const cote = theme.tailles.marqueurChoisi;
  return (
    <View
      testID="point-choisi"
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - cote / 2,
        top: y - cote / 2,
        width: cote,
        height: cote,
        borderRadius: theme.rayons.rond,
        backgroundColor: theme.couleurs.corail,
        borderWidth: theme.tailles.traitEpais,
        borderColor: theme.couleurs.encre,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icone nom="epingle" taille="petite" trait={2.5} />
    </View>
  );
}

function useClavierOuvert(): boolean {
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    const abonnements = [
      Keyboard.addListener('keyboardDidShow', () => {
        setOuvert(true);
      }),
      Keyboard.addListener('keyboardDidHide', () => {
        setOuvert(false);
      }),
    ];
    return () => {
      for (const abonnement of abonnements) abonnement.remove();
    };
  }, []);
  return ouvert;
}
