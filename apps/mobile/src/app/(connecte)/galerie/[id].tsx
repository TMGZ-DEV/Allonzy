import type { CritereTriGalerie, PhotoGalerie } from '@allonzy/shared';
import {
  PHOTOS_PAR_ENVOI,
  PHOTOS_SUPPRESSION_MAX,
  PHOTOS_TELECHARGEMENT_MAX,
} from '@allonzy/shared';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  Polaroid,
  Retour,
  Segments,
  Texte,
  useHautEcran,
} from '../../../composants';
import { jourInstant } from '../../../dates';
import {
  type BilanEnvoi,
  EtatRequete,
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
import { useSalonGroupe } from '../../../temps-reel';
import { theme } from '../../../theme';

/**
 * Galerie photo du groupe (T07.1, maquette « 22 »), ouverte depuis l'accueil ou l'onglet Plus : la même
 * pour tous ses membres. « Ajouter des photos » ouvre la photothèque (10 photos au plus) ; les photos des
 * autres membres arrivent par le temps réel. Toucher une photo l'ouvre en grand (T07.2) ;
 * « Sélectionner » ou un appui long ouvre la sélection (T07.3), à télécharger (T07.5) ou à supprimer
 * (T07.6). Ouvrir la galerie remet les nouvelles photos à zéro.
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
  const nombre = photos.length;
  // Une photo retirée entre-temps ne compte plus.
  const cochees = selection ? photos.filter((p) => selection.has(p.id)) : [];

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
                  apres={() => {
                    setSelection(null);
                  }}
                />
              ) : (
                <Segments
                  options={CRITERES}
                  valeur={tri.tri}
                  onChange={(critere) => {
                    choisirTriGalerie({ tri: critere, ordre: ORDRE_NATUREL[critere] });
                  }}
                />
              )}
              <Grille photos={photos} selection={selection} onSelection={setSelection} />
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

/** Grille de trois colonnes, dans l'ordre choisi ; une photo touchée s'ouvre en grand ou se coche. */
function Grille({
  photos,
  selection,
  onSelection,
}: {
  photos: PhotoGalerie[];
  selection: ReadonlySet<string> | null;
  onSelection: (selection: ReadonlySet<string>) => void;
}) {
  const moiId = useMoi().data?.id;
  const [ouverteId, setOuverteId] = useState<string>();
  // Retrouvée par identifiant : la photo suit les rafraîchissements (nouvelle URL de lecture).
  const ouverte = photos.find((p) => p.id === ouverteId);
  const auteur = (p: PhotoGalerie) => (p.auteur.utilisateurId === moiId ? 'toi' : p.auteur.pseudo);

  function basculer(photoId: string) {
    const suivante = new Set(selection);
    if (!suivante.delete(photoId)) suivante.add(photoId);
    onSelection(suivante);
  }

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -theme.espacements.e8 / 2 }}>
        {photos.map((photo, i) => {
          const cochee = selection?.has(photo.id) ?? false;
          return (
            <Pressable
              key={photo.id}
              accessibilityRole={selection ? 'checkbox' : 'button'}
              accessibilityState={selection ? { checked: cochee } : undefined}
              accessibilityLabel={`Photo ${String(i + 1)} sur ${String(photos.length)}, ajoutée par ${auteur(photo)}, ${jourInstant(photo.creeLe)}`}
              accessibilityHint={
                selection
                  ? 'Coche ou décoche la photo.'
                  : 'Ouvre la photo en grand. Appui long : sélectionner.'
              }
              onPress={() => {
                if (selection) basculer(photo.id);
                else setOuverteId(photo.id);
              }}
              onLongPress={() => {
                if (!selection) onSelection(new Set([photo.id]));
              }}
              style={{ width: '33.333%', padding: theme.espacements.e8 / 2 }}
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
                <View
                  style={{
                    position: 'absolute',
                    top: theme.espacements.e12,
                    right: theme.espacements.e12,
                    width: theme.tailles.pastille,
                    height: theme.tailles.pastille,
                    borderRadius: theme.rayons.rond,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.couleurs.encre,
                  }}
                >
                  <Icone nom="coche" couleur="blanc" taille="petite" trait={3} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <Modal
        visible={ouverte !== undefined}
        animationType="fade"
        // Android : la fenêtre passe sous les barres du système, `DetailPhoto` garde la zone sûre.
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          setOuverteId(undefined);
        }}
      >
        {ouverte ? (
          <DetailPhoto
            photo={ouverte}
            auteur={auteur(ouverte)}
            fermer={() => {
              setOuverteId(undefined);
            }}
          />
        ) : null}
      </Modal>
    </>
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
  apres,
}: {
  groupeId: string;
  photos: readonly PhotoGalerie[];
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

/** Une photo en grand sur fond noir, avec le pseudo de son auteur et sa date d'ajout (T07.2). */
function DetailPhoto({
  photo,
  auteur,
  fermer,
}: {
  photo: PhotoGalerie;
  auteur: string;
  fermer: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.couleurs.encre,
        paddingTop: useHautEcran(),
        paddingHorizontal: theme.tailles.margeEcran,
        paddingBottom: Math.max(theme.espacements.e28, bottom),
        gap: theme.espacements.e16,
      }}
    >
      <StatusBar style="light" />
      <View style={{ alignSelf: 'flex-end' }}>
        <BoutonRond
          icone="fermer"
          annonce="Fermer la photo"
          fond="texteAttenue"
          couleur="blanc"
          tailleIcone="normale"
          onPress={fermer}
        />
      </View>
      <Image
        source={{ uri: photo.url }}
        accessibilityLabel={`Photo ajoutée par ${auteur}`}
        // Photo entière, jamais recadrée : elle prend la place entre le bouton et la légende.
        resizeMode="contain"
        style={{ flex: 1, width: '100%', borderRadius: theme.rayons.liste }}
      />
      <View>
        <Texte variante="titreCarte" couleur="blanc">{`Ajoutée par ${auteur}`}</Texte>
        <Texte variante="courant" couleur="pierre" style={{ paddingTop: theme.espacements.e4 }}>
          {jourInstant(photo.creeLe)}
        </Texte>
      </View>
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
