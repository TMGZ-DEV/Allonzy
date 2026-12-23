import type { CritereTriGalerie, PhotoGalerie, TriGalerie } from '@allonzy/shared';
import {
  PHOTOS_PAR_ENVOI,
  PHOTOS_SUPPRESSION_MAX,
  PHOTOS_TELECHARGEMENT_MAX,
} from '@allonzy/shared';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, View, type ViewStyle } from 'react-native';

import {
  Bouton,
  BoutonRond,
  Confirmation,
  DessinAzulejo,
  DessinMer,
  DessinTram,
  Ecran,
  EtatVide,
  Icone,
  Lien,
  Polaroid,
  Retour,
  Segments,
  Texte,
} from '../../../composants';
import { jourInstant } from '../../../dates';
import {
  type BilanEnvoi,
  EtatRequete,
  useAimerPhoto,
  useAjouterPhotos,
  useGalerie,
  useMarquerVu,
  useMembres,
  useMoi,
  useSupprimerPhotos,
  useTelechargerPhotos,
  useTirerPourRafraichir,
} from '../../../donnees';
import { trierSelection, type Refus } from '../../../galerie/preparation';
import { choisirTriGalerie, ORDRE_NATUREL, useTriGalerie } from '../../../galerie/tri';
import { PhotoEnGrand } from '../../../photos/PhotoEnGrand';
import { useSalonGroupe } from '../../../temps-reel';
import { theme } from '../../../theme';

/**
 * Galerie photo du groupe (T07.1, maquette « 22 »), ouverte depuis l'accueil ou l'onglet Plus : la même
 * pour tous ses membres. « Ajouter des photos » ouvre la photothèque (10 photos au plus) ; les photos des
 * autres membres arrivent par le temps réel. Toucher une photo l'ouvre en grand (T07.2) ;
 * « Sélectionner » ou un appui long ouvre la sélection (T07.3), à télécharger (T07.5) ou à supprimer
 * (T07.6). Les photos aimées depuis la photo en grand sont reprises en haut (T07.8). Ouvrir la galerie remet les nouvelles photos à zéro.
 */
export default function EcranGalerie() {
  const { id, depuis } = useLocalSearchParams<{ id: string; depuis?: string }>();
  const router = useRouter();
  const tri = useTriGalerie();
  const galerie = useGalerie(id, tri);
  const rafraichir = useTirerPourRafraichir(galerie.refetch);
  /** Photos cochées ; null hors du mode sélection. */
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);
  useSalonGroupe(id);

  const photos = galerie.data?.photos ?? [];
  const aimees = galerie.data?.aimees ?? [];
  const nombre = photos.length;
  // Une photo retirée entre-temps ne compte plus ; une photo aimée est dans les deux listes mais ne
  // compte qu'une fois.
  const visibles = new Map([...photos, ...aimees].map((p) => [p.id, p]));
  const cochees = selection ? [...visibles.values()].filter((p) => selection.has(p.id)) : [];

  const { mutate: marquerVu } = useMarquerVu(id);
  useFocusEffect(
    useCallback(() => {
      if (nombre > 0) marquerVu('photos');
    }, [nombre, marquerVu]),
  );

  return (
    <Ecran rafraichir={rafraichir}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Retour
          libelle={depuis === 'accueil' ? 'Accueil' : 'Plus'}
          onPress={() => {
            router.back();
          }}
        />
        {nombre > 0 ? (
          <Bouton
            libelle={selection ? 'Annuler' : 'Sélectionner'}
            variante="neutre"
            taille="petit"
            onPress={() => {
              setSelection(selection ? null : new Set());
            }}
          />
        ) : null}
      </View>
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}
      >
        <Texte variante="titrePage" accessibilityRole="header">
          Galerie
        </Texte>
        {nombre > 0 ? (
          <Texte
            variante="bouton"
            accessibilityLiveRegion={selection ? 'polite' : 'none'}
            style={{ paddingBottom: theme.espacements.e6 }}
          >
            {selection
              ? `${String(cochees.length)} ${cochees.length > 1 ? 'sélectionnées' : 'sélectionnée'}`
              : `${String(nombre)} ${nombre > 1 ? 'photos' : 'photo'}`}
          </Texte>
        ) : null}
      </View>
      <EtatRequete requete={galerie}>
        {() =>
          nombre === 0 ? (
            <GalerieVide />
          ) : (
            <>
              {selection ? (
                <ActionsSelection
                  groupeId={id}
                  photos={cochees}
                  toutDecocher={() => {
                    setSelection(new Set());
                  }}
                  apres={() => {
                    setSelection(null);
                  }}
                />
              ) : null}
              <Photos
                groupeId={id}
                photos={photos}
                aimees={aimees}
                selection={selection}
                onSelection={setSelection}
              >
                {selection ? null : <TriPhotos />}
              </Photos>
            </>
          )
        }
      </EtatRequete>
      <AjoutPhotos groupeId={id} />
    </Ecran>
  );
}

const CRITERES: readonly { valeur: CritereTriGalerie; libelle: string }[] = [
  { valeur: 'date', libelle: 'Par date' },
  { valeur: 'auteur', libelle: 'Par auteur' },
];

/** Ordre affiché, dit par le lecteur d'écran ; la flèche descend dans l'ordre naturel du critère. */
const ORDRES: Record<CritereTriGalerie, Record<TriGalerie['ordre'], string>> = {
  date: { desc: 'Plus récentes d’abord', asc: 'Plus anciennes d’abord' },
  auteur: { asc: 'Auteurs de A à Z', desc: 'Auteurs de Z à A' },
};

/** Tri de la galerie (T07.7) : le critère, puis un bouton qui inverse l'ordre. */
function TriPhotos() {
  const { tri, ordre } = useTriGalerie();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.e8 }}>
      <View style={{ flex: 1 }}>
        <Segments
          options={CRITERES}
          valeur={tri}
          onChange={(critere) => {
            choisirTriGalerie({ tri: critere, ordre: ORDRE_NATUREL[critere] });
          }}
        />
      </View>
      <BoutonRond
        icone={ordre === ORDRE_NATUREL[tri] ? 'descendant' : 'montant'}
        annonce={`${ORDRES[tri][ordre]}. Inverser l’ordre`}
        onPress={() => {
          choisirTriGalerie({ tri, ordre: ordre === 'asc' ? 'desc' : 'asc' });
        }}
      />
    </View>
  );
}

/** Galerie sans photo : les trois dessins de la maquette tiennent la place. */
function GalerieVide() {
  const [gauche, milieu, droite] = theme.rotations.polaroids;
  return (
    <View style={{ paddingTop: theme.espacements.e24 }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.espacements.e8 }}
      >
        <Polaroid rotation={gauche}>
          <DessinTram />
        </Polaroid>
        <Polaroid rotation={milieu}>
          <DessinMer />
        </Polaroid>
        <Polaroid rotation={droite}>
          <DessinAzulejo />
        </Polaroid>
      </View>
      <EtatVide
        titre="Aucune photo"
        message="Partage ici les souvenirs du voyage : tout le groupe les verra."
      />
    </View>
  );
}

/**
 * Rangée « Coups de cœur » (T07.8), puis grille de trois colonnes dans l'ordre choisi. Une photo aimée
 * est dans les deux ; une photo touchée s'ouvre en grand ou se coche. `children` : entre les deux.
 */
function Photos({
  groupeId,
  photos,
  aimees,
  selection,
  onSelection,
  children,
}: {
  groupeId: string;
  photos: PhotoGalerie[];
  aimees: PhotoGalerie[];
  selection: ReadonlySet<string> | null;
  onSelection: (selection: ReadonlySet<string>) => void;
  children?: ReactNode;
}) {
  const moiId = useMoi().data?.id;
  const { mutate: aimer, variables: appui, error, reset } = useAimerPhoto(groupeId);
  const [ouverteId, setOuverteId] = useState<string>();
  // Retrouvée par identifiant : la photo suit les rafraîchissements (nouvelle URL de lecture).
  // Photo ancienne, connue par les seuls favoris : elle reste ouverte quand on retire son « j'aime ».
  const ouverte = [...photos, ...aimees, ...(appui ? [appui.photo] : [])].find(
    (p) => p.id === ouverteId,
  );
  const idsAimees = new Set(aimees.map((p) => p.id));
  const aimee = ouverte !== undefined && idsAimees.has(ouverte.id);
  const auteur = (p: PhotoGalerie) => (p.auteur.utilisateurId === moiId ? 'toi' : p.auteur.pseudo);

  const vignette = (photo: PhotoGalerie, rang: string, dansRangee: boolean) => {
    const marquee = !dansRangee && idsAimees.has(photo.id);
    return (
      <Vignette
        key={photo.id}
        photo={photo}
        libelle={`${rang}, ajoutée par ${auteur(photo)}, ${jourInstant(photo.creeLe)}${marquee ? ', aimée' : ''}`}
        cochee={selection ? selection.has(photo.id) : undefined}
        aimee={marquee}
        largeur={dansRangee ? theme.tailles.vignette + theme.espacements.e8 : '33.333%'}
        onPress={() => {
          if (!selection) {
            setOuverteId(photo.id);
            return;
          }
          const suivante = new Set(selection);
          if (!suivante.delete(photo.id)) suivante.add(photo.id);
          onSelection(suivante);
        }}
        onLongPress={() => {
          if (!selection) onSelection(new Set([photo.id]));
        }}
      />
    );
  };

  return (
    <>
      {error && !ouverte ? (
        <Texte variante="detail" couleur="erreur" accessibilityRole="alert">
          {error.message}
        </Texte>
      ) : null}
      {aimees.length > 0 ? (
        <View style={{ gap: theme.espacements.e8 }}>
          <Texte variante="titreSection" accessibilityRole="header">
            Coups de cœur
          </Texte>
          {/* La rangée défile jusqu'aux bords de l'écran. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -theme.tailles.margeEcran }}
            contentContainerStyle={{
              paddingHorizontal: theme.tailles.margeEcran - theme.espacements.e8 / 2,
            }}
          >
            {aimees.map((photo, i) =>
              vignette(photo, `Coup de cœur ${String(i + 1)} sur ${String(aimees.length)}`, true),
            )}
          </ScrollView>
        </View>
      ) : null}
      {children}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -theme.espacements.e8 / 2 }}>
        {photos.map((photo, i) =>
          vignette(photo, `Photo ${String(i + 1)} sur ${String(photos.length)}`, false),
        )}
      </View>
      <PhotoEnGrand
        photo={ouverte ? { ...ouverte, auteur: auteur(ouverte) } : undefined}
        fermer={() => {
          setOuverteId(undefined);
          // Échec déjà lu ici ; s'il arrive après la fermeture, la galerie le montre.
          if (error) reset();
        }}
        aime={{
          aimee,
          basculer: () => {
            if (ouverte) aimer({ photo: ouverte, aimee: !aimee });
          },
          erreur: appui?.photo.id === ouverteId ? error?.message : undefined,
        }}
      />
    </>
  );
}

/** Miniature d'une photo : coche en haut à droite, petit cœur en bas à droite si elle est aimée. */
function Vignette({
  photo,
  libelle,
  cochee,
  aimee,
  largeur,
  onPress,
  onLongPress,
}: {
  photo: PhotoGalerie;
  libelle: string;
  /** Absent hors du mode sélection. */
  cochee: boolean | undefined;
  aimee: boolean;
  largeur: ViewStyle['width'];
  onPress: () => void;
  onLongPress: () => void;
}) {
  const enSelection = cochee !== undefined;
  return (
    <Pressable
      accessibilityRole={enSelection ? 'checkbox' : 'button'}
      accessibilityState={enSelection ? { checked: cochee } : undefined}
      accessibilityLabel={libelle}
      accessibilityHint={
        enSelection
          ? 'Coche ou décoche la photo.'
          : 'Ouvre la photo en grand. Appui long : sélectionner.'
      }
      onPress={onPress}
      onLongPress={onLongPress}
      style={{ width: largeur, padding: theme.espacements.e8 / 2 }}
    >
      <Image
        // Miniature dans la grille (T07.10) ; la photo complète s'ouvre au toucher.
        source={{ uri: photo.miniature.url }}
        resizeMode="cover"
        style={{
          height: theme.tailles.vignette,
          borderRadius: theme.rayons.bouton,
          backgroundColor: theme.couleurs.pierre,
          borderWidth: cochee ? theme.tailles.traitSelection : 0,
          borderColor: theme.couleurs.encre,
        }}
      />
      {cochee ? (
        <PastillePhoto position={{ top: theme.espacements.e12 }}>
          <Icone nom="coche" couleur="blanc" taille="petite" trait={3} />
        </PastillePhoto>
      ) : null}
      {aimee ? (
        <PastillePhoto position={{ bottom: theme.espacements.e12 }}>
          <Icone nom="coeurPlein" couleur="corail" taille="petite" />
        </PastillePhoto>
      ) : null}
    </Pressable>
  );
}

function PastillePhoto({ position, children }: { position: ViewStyle; children: ReactNode }) {
  return (
    <View
      style={{
        position: 'absolute',
        right: theme.espacements.e12,
        ...position,
        width: theme.tailles.pastille,
        height: theme.tailles.pastille,
        borderRadius: theme.rayons.rond,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.couleurs.encre,
      }}
    >
      {children}
    </View>
  );
}

/** Libellé de l'indicateur de progression du téléchargement (T07.5) ; taille inconnue : sans %. */
function libelleProgression(fraction: number): string {
  if (fraction <= 0) return 'Téléchargement…';
  return `Téléchargement… ${String(Math.round(fraction * 100))} %`;
}

/**
 * Actions sur les photos cochées. Télécharger (T07.5) : une seule arrive telle quelle, plusieurs
 * dans une archive ZIP, puis la feuille de partage du téléphone s'ouvre. Supprimer (T07.6), après
 * confirmation : ses propres photos, ou toutes pour l'administrateur ; le serveur revérifie.
 */
function ActionsSelection({
  groupeId,
  photos,
  toutDecocher,
  apres,
}: {
  groupeId: string;
  photos: readonly PhotoGalerie[];
  toutDecocher: () => void;
  apres: () => void;
}) {
  const moiId = useMoi().data?.id;
  const membres = useMembres(groupeId).data;
  const { mutateAsync: supprimer } = useSupprimerPhotos(groupeId);
  const [confirmation, setConfirmation] = useState(false);
  const photoIds = photos.map((p) => p.id);
  const telechargement = useTelechargerPhotos(groupeId);
  const [erreur, setErreur] = useState<string>();
  const tropATelecharger = photoIds.length > PHOTOS_TELECHARGEMENT_MAX;

  async function telecharger() {
    if (telechargement.isPending || tropATelecharger) return;
    setErreur(undefined);
    try {
      await telechargement.mutateAsync(photoIds);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Le téléchargement a échoué. Réessaie.');
    }
  }

  const suisAdmin = membres?.some((m) => m.utilisateurId === moiId && m.role === 'ADMIN') ?? false;
  const toutesAMoi = photos.every((p) => p.auteur.utilisateurId === moiId);
  const tropASupprimer = photos.length > PHOTOS_SUPPRESSION_MAX;
  const une = photos.length === 1;
  const vide = photos.length === 0;

  return (
    <View style={{ gap: theme.espacements.e6 }}>
      <View style={{ flexDirection: 'row', gap: theme.espacements.e10 }}>
        <Bouton
          libelle="Télécharger"
          icone="telecharger"
          chargement={telechargement.isPending}
          desactive={vide || tropATelecharger}
          style={{ flex: 1 }}
          onPress={() => {
            void telecharger();
          }}
        />
        <Bouton
          libelle="Supprimer"
          icone="poubelle"
          variante="danger"
          desactive={vide || tropASupprimer || !(suisAdmin || toutesAMoi)}
          style={{ flex: 1 }}
          onPress={() => {
            setConfirmation(true);
          }}
        />
      </View>
      {vide ? null : <Lien libelle="Tout désélectionner" onPress={toutDecocher} />}
      {telechargement.progression !== undefined ? (
        <Texte variante="detail" couleur="texteSecondaire" accessibilityLiveRegion="polite">
          {libelleProgression(telechargement.progression)}
        </Texte>
      ) : null}
      {tropATelecharger ? (
        <Texte variante="detail" couleur="erreur">
          {`${String(PHOTOS_TELECHARGEMENT_MAX)} photos au plus par téléchargement.`}
        </Texte>
      ) : null}
      {tropASupprimer ? (
        <Texte variante="detail" couleur="texteSecondaire">
          {`${String(PHOTOS_SUPPRESSION_MAX)} photos au plus par suppression.`}
        </Texte>
      ) : !suisAdmin && !toutesAMoi && moiId !== undefined && membres !== undefined ? (
        <Texte variante="detail" couleur="texteSecondaire">
          Tu ne peux supprimer que tes photos.
        </Texte>
      ) : null}
      {erreur ? (
        <Texte variante="detail" couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
      <Confirmation
        visible={confirmation}
        onFermer={() => {
          setConfirmation(false);
        }}
        question={
          une ? 'Supprimer cette photo ?' : `Supprimer ces ${String(photos.length)} photos ?`
        }
        consequence={`${une ? 'Elle disparaîtra' : 'Elles disparaîtront'} de la galerie et des messages, pour tout le groupe.`}
        action={async () => {
          await supprimer(photoIds);
          apres();
        }}
      />
    </View>
  );
}

/** Choix des photos, contrôle (format, taille, nombre), envoi, puis bilan des refus. */
function AjoutPhotos({ groupeId }: { groupeId: string }) {
  const ajout = useAjouterPhotos(groupeId);
  const [erreur, setErreur] = useState<string>();
  const [refus, setRefus] = useState<Refus[]>([]);
  const [bilan, setBilan] = useState<BilanEnvoi>();

  async function choisir() {
    if (ajout.isPending) return;
    setErreur(undefined);
    setRefus([]);
    setBilan(undefined);
    const choix = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: PHOTOS_PAR_ENVOI,
      // iOS : le HEIC arrive déjà converti en JPEG quand c'est possible.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      exif: false,
      quality: 1,
    });
    if (choix.canceled) return;
    const tri = trierSelection(choix.assets);
    if (tri.erreur) {
      setErreur(tri.erreur);
      return;
    }
    setRefus(tri.refus);
    if (tri.acceptees.length === 0) return;
    try {
      const resultat = await ajout.mutateAsync(
        tri.acceptees.map(({ photo, nom }) => ({ uri: photo.uri, nom })),
      );
      setRefus([...tri.refus, ...resultat.refus]);
      setBilan(resultat);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Une erreur est survenue. Réessaie.');
    }
  }

  return (
    <View style={{ gap: theme.espacements.e6, marginTop: 'auto' }}>
      {bilan && bilan.ajoutees > 0 ? (
        <Texte variante="detail" couleur="succes">
          {bilan.ajoutees === 1 ? '1 photo ajoutée.' : `${String(bilan.ajoutees)} photos ajoutées.`}
        </Texte>
      ) : null}
      {erreur ? (
        <Texte variante="detail" couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
      {refus.map((r, i) => (
        <Texte key={`${r.nom}-${String(i)}`} variante="detail" couleur="erreur">
          {`${r.nom} : ${r.message}`}
        </Texte>
      ))}
      <Bouton
        libelle="Ajouter des photos"
        icone="plus"
        chargement={ajout.isPending}
        onPress={() => {
          void choisir();
        }}
      />
    </View>
  );
}
