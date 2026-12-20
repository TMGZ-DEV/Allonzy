import type { CritereTriGalerie, OrdreTri, PhotoGalerie } from '@allonzy/shared';
import {
  PHOTOS_PAR_ENVOI,
  PHOTOS_SUPPRESSION_MAX,
  PHOTOS_TELECHARGEMENT_MAX,
} from '@allonzy/shared';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';

import {
  Bouton,
  Ecran,
  EtatVide,
  Segments,
  SuppressionConfirmee,
  Texte,
} from '../../../composants';
import { dateAjoutAffichee } from '../../../dates';
import {
  type BilanEnvoi,
  EtatRequete,
  useAjouterPhotos,
  useGalerie,
  useMembres,
  useMoi,
  useSupprimerPhotos,
  useTelechargerPhotos,
  useTirerPourRafraichir,
} from '../../../donnees';
import { trierSelection, type Refus } from '../../../galerie/preparation';
import { choisirTriGalerie, ORDRE_NATUREL, useTriGalerie } from '../../../galerie/tri';
import { useSalonGroupe } from '../../../temps-reel';
import { useTheme } from '../../../theme';

/**
 * Galerie photo du groupe (T07.1), ouverte depuis l'onglet Plus : la même pour tous ses membres.
 * « Ajouter des photos » ouvre la photothèque (10 photos au plus) ; les photos des autres membres
 * arrivent par le temps réel. Toucher une photo l'ouvre en grand, avec son auteur et sa date (T07.2).
 * Les photos se trient par date d'ajout ou par auteur (T07.7).
 */
export default function EcranGalerie() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const tri = useTriGalerie();
  const galerie = useGalerie(id, tri);
  const rafraichir = useTirerPourRafraichir(galerie.refetch);
  useSalonGroupe(id);
  return (
    <Ecran rafraichir={rafraichir}>
      <Bouton
        libelle="‹ Plus"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Galerie</Texte>
      <AjoutPhotos groupeId={id} />
      <EtatRequete requete={galerie}>
        {({ photos }) =>
          photos.length === 0 ? (
            <EtatVide
              titre="Aucune photo"
              message="Partage ici les souvenirs du voyage : tout le groupe les verra."
            />
          ) : (
            <>
              <TriPhotos />
              <Grille groupeId={id} photos={photos} />
            </>
          )
        }
      </EtatRequete>
    </Ecran>
  );
}

const CRITERES: readonly { valeur: CritereTriGalerie; libelle: string }[] = [
  { valeur: 'date', libelle: 'Date d’ajout' },
  { valeur: 'auteur', libelle: 'Auteur' },
];

const ORDRES: Record<CritereTriGalerie, readonly { valeur: OrdreTri; libelle: string }[]> = {
  date: [
    { valeur: 'desc', libelle: 'Plus récentes' },
    { valeur: 'asc', libelle: 'Plus anciennes' },
  ],
  auteur: [
    { valeur: 'asc', libelle: 'A → Z' },
    { valeur: 'desc', libelle: 'Z → A' },
  ],
};

/**
 * Sélecteur de tri (T07.7) : critère, puis ordre. Changer de critère reprend son ordre naturel.
 * Le choix est gardé pour la session, dans tous les groupes.
 */
function TriPhotos() {
  const { tri, ordre } = useTriGalerie();
  return (
    <View>
      <Texte variante="legende" couleur="texteSecondaire">
        Trier par
      </Texte>
      <Segments
        options={CRITERES}
        valeur={tri}
        onChange={(critere) => {
          choisirTriGalerie({ tri: critere, ordre: ORDRE_NATUREL[critere] });
        }}
      />
      <Segments
        options={ORDRES[tri]}
        valeur={ordre}
        onChange={(nouvelOrdre) => {
          choisirTriGalerie({ tri, ordre: nouvelOrdre });
        }}
      />
    </View>
  );
}

/** Libellé du compteur du mode sélection (T07.3). */
function libelleSelection(nombre: number): string {
  if (nombre === 0) return 'Aucune photo sélectionnée';
  return nombre === 1 ? '1 photo sélectionnée' : `${String(nombre)} photos sélectionnées`;
}

/**
 * Grille de trois colonnes, dans l'ordre choisi ; une photo touchée s'ouvre en grand.
 * Mode sélection (T07.3) : « Sélectionner » ou un appui long, puis chaque photo touchée se coche ;
 * « Télécharger » enregistre les photos cochées sur le téléphone (T07.5) ; « Supprimer » les retire
 * de la galerie après confirmation (T07.6).
 */
function Grille({ groupeId, photos }: { groupeId: string; photos: PhotoGalerie[] }) {
  const theme = useTheme();
  const [ouverteId, setOuverteId] = useState<string>();
  const [selection, setSelection] = useState<ReadonlySet<string>>();
  // Retrouvée par identifiant : la photo suit les rafraîchissements (nouvelle URL de lecture).
  const ouverte = photos.find((p) => p.id === ouverteId);
  // Une photo retirée entre-temps ne compte plus.
  const selectionnees = selection ? photos.filter((p) => selection.has(p.id)) : [];
  const nombreSelectionnees = selectionnees.length;

  function basculer(photoId: string) {
    setSelection((actuelle) => {
      const suivante = new Set(actuelle);
      if (suivante.has(photoId)) suivante.delete(photoId);
      else suivante.add(photoId);
      return suivante;
    });
  }

  return (
    <>
      {selection ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            // Compteur et boutons passent à la ligne sur un écran étroit ou une grande police.
            flexWrap: 'wrap',
            gap: theme.espacements.s,
          }}
        >
          <Texte variante="corpsFort" accessibilityLiveRegion="polite">
            {libelleSelection(nombreSelectionnees)}
          </Texte>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.espacements.s }}>
            {nombreSelectionnees > 0 && (
              <BoutonTelecharger groupeId={groupeId} photoIds={selectionnees.map((p) => p.id)} />
            )}
            {nombreSelectionnees > 0 && (
              // T07.4 : vide la sélection sans quitter le mode sélection.
              <Bouton
                libelle="Tout désélectionner"
                variante="contour"
                onPress={() => {
                  setSelection(new Set());
                }}
              />
            )}
            <Bouton
              libelle="Annuler"
              variante="contour"
              onPress={() => {
                setSelection(undefined);
              }}
            />
          </View>
        </View>
      ) : (
        <Bouton
          libelle="Sélectionner"
          variante="contour"
          onPress={() => {
            setSelection(new Set());
          }}
        />
      )}
      {nombreSelectionnees > 0 && (
        <SupprimerSelection
          groupeId={groupeId}
          photos={selectionnees}
          apres={() => {
            setSelection(undefined);
          }}
        />
      )}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          marginHorizontal: -theme.espacements.xs / 2,
        }}
      >
        {photos.map((photo, rang) => {
          const cochee = selection?.has(photo.id) ?? false;
          return (
            <Pressable
              key={photo.id}
              accessibilityRole={selection ? 'checkbox' : 'button'}
              accessibilityState={selection ? { checked: cochee } : undefined}
              accessibilityLabel={`Photo ${String(rang + 1)} sur ${String(photos.length)}`}
              accessibilityHint={
                selection
                  ? 'Coche ou décoche la photo.'
                  : 'Ouvre la photo en grand, avec son auteur et sa date d’ajout. Appui long : sélectionner.'
              }
              onPress={() => {
                if (selection) basculer(photo.id);
                else setOuverteId(photo.id);
              }}
              onLongPress={() => {
                if (!selection) setSelection(new Set([photo.id]));
              }}
              style={{ width: '33.333%', padding: theme.espacements.xs / 2 }}
            >
              <Image
                // Miniature dans la grille (T07.10) ; la photo complète s'ouvre au toucher.
                source={{ uri: photo.miniature.url }}
                resizeMode="cover"
                style={{
                  aspectRatio: 1,
                  borderRadius: theme.rayons.petit,
                  backgroundColor: theme.couleurs.surfaceAlt,
                  // Photo cochée : cadre épais de la couleur principale et image atténuée.
                  borderWidth: cochee ? theme.tailles.traitEpais : 0,
                  borderColor: theme.couleurs.primaire,
                  opacity: cochee ? theme.opacites.appui : 1,
                }}
              />
              {cochee ? (
                <View
                  style={{
                    position: 'absolute',
                    top: theme.espacements.s,
                    right: theme.espacements.s,
                    minWidth: theme.espacements.xl,
                    height: theme.espacements.xl,
                    borderRadius: theme.rayons.rond,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.couleurs.primaire,
                  }}
                >
                  <Texte variante="legende" couleur="surPrimaire">
                    ✓
                  </Texte>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <Modal
        visible={ouverte !== undefined}
        animationType="slide"
        // Android : la fenêtre passe sous la barre d'état, `Ecran` ajoute lui-même la zone sûre.
        statusBarTranslucent
        onRequestClose={() => {
          setOuverteId(undefined);
        }}
      >
        {ouverte ? (
          <DetailPhoto
            photo={ouverte}
            fermer={() => {
              setOuverteId(undefined);
            }}
          />
        ) : null}
      </Modal>
    </>
  );
}

/**
 * Suppression des photos cochées (T07.6), après confirmation : possible si toutes sont du lecteur,
 * ou s'il est administrateur du groupe. Le serveur revérifie ces droits.
 */
function SupprimerSelection({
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
  const suppression = useSupprimerPhotos(groupeId);
  const suisAdmin = membres?.some((m) => m.utilisateurId === moiId && m.role === 'ADMIN') ?? false;
  const toutesAMoi = photos.every((p) => p.auteur.utilisateurId === moiId);
  const tropNombreuses = photos.length > PHOTOS_SUPPRESSION_MAX;
  const nombre = photos.length === 1 ? 'cette photo' : `ces ${String(photos.length)} photos`;
  return (
    <>
      <SuppressionConfirmee
        autorisee={(suisAdmin || toutesAMoi) && !tropNombreuses}
        libelle="Supprimer"
        question={`Supprimer ${nombre} ?`}
        consequence={`${photos.length === 1 ? 'Elle disparaîtra' : 'Elles disparaîtront'} de la galerie et des messages, pour tout le groupe.`}
        confirmer="Supprimer définitivement"
        chargement={suppression.isPending}
        supprimer={async () => {
          await suppression.mutateAsync(photos.map((p) => p.id));
          apres();
        }}
      />
      {tropNombreuses ? (
        <Texte variante="legende" couleur="texteSecondaire">
          {`${String(PHOTOS_SUPPRESSION_MAX)} photos au plus par suppression.`}
        </Texte>
      ) : !suisAdmin && !toutesAMoi && moiId !== undefined && membres !== undefined ? (
        <Texte variante="legende" couleur="texteSecondaire">
          Tu ne peux supprimer que tes photos.
        </Texte>
      ) : null}
    </>
  );
}

/** Libellé de l'indicateur de progression du téléchargement (T07.5) ; taille inconnue : sans %. */
function libelleProgression(fraction: number): string {
  if (fraction <= 0) return 'Téléchargement…';
  return `Téléchargement… ${String(Math.round(fraction * 100))} %`;
}

/**
 * Télécharge les photos cochées (T07.5) : une seule arrive telle quelle, plusieurs dans une archive
 * ZIP ; la feuille de partage du téléphone s'ouvre ensuite. Progression et erreur sous le bouton.
 */
function BoutonTelecharger({
  groupeId,
  photoIds,
}: {
  groupeId: string;
  photoIds: readonly string[];
}) {
  const theme = useTheme();
  const telechargement = useTelechargerPhotos(groupeId);
  const [erreur, setErreur] = useState<string>();
  const tropNombreuses = photoIds.length > PHOTOS_TELECHARGEMENT_MAX;

  async function telecharger() {
    if (telechargement.isPending || tropNombreuses) return;
    setErreur(undefined);
    try {
      await telechargement.mutateAsync(photoIds);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Le téléchargement a échoué. Réessaie.');
    }
  }

  return (
    <View style={{ gap: theme.espacements.xs }}>
      <Bouton
        libelle="Télécharger"
        chargement={telechargement.isPending}
        desactive={tropNombreuses}
        onPress={() => {
          void telecharger();
        }}
      />
      {telechargement.progression !== undefined ? (
        <Texte variante="legende" couleur="texteSecondaire" accessibilityLiveRegion="polite">
          {libelleProgression(telechargement.progression)}
        </Texte>
      ) : null}
      {tropNombreuses ? (
        <Texte variante="legende" couleur="erreur">
          {`${String(PHOTOS_TELECHARGEMENT_MAX)} photos au plus par téléchargement.`}
        </Texte>
      ) : null}
      {erreur ? (
        <Texte variante="legende" couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
    </View>
  );
}

/** Vue détaillée d'une photo : en grand, avec le pseudo de son auteur et sa date d'ajout (T07.2). */
function DetailPhoto({ photo, fermer }: { photo: PhotoGalerie; fermer: () => void }) {
  const theme = useTheme();
  const moiId = useMoi().data?.id;
  const auteur = photo.auteur.utilisateurId === moiId ? 'toi' : photo.auteur.pseudo;
  return (
    <Ecran>
      <Bouton libelle="‹ Galerie" variante="contour" onPress={fermer} />
      <Image
        source={{ uri: photo.url }}
        accessibilityLabel={`Photo ajoutée par ${auteur}`}
        resizeMode="contain"
        style={{
          width: '100%',
          aspectRatio: 1,
          borderRadius: theme.rayons.petit,
          backgroundColor: theme.couleurs.surfaceAlt,
        }}
      />
      <View style={{ gap: theme.espacements.xs }}>
        <Texte variante="corpsFort">{`Ajoutée par ${auteur}`}</Texte>
        <Texte variante="legende" couleur="texteSecondaire">
          {dateAjoutAffichee(photo.creeLe)}
        </Texte>
      </View>
    </Ecran>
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
    <>
      <Bouton
        libelle="Ajouter des photos"
        chargement={ajout.isPending}
        onPress={() => {
          void choisir();
        }}
      />
      <Texte variante="legende" couleur="texteSecondaire">
        {`JPG, PNG ou HEIC, 10 Mo au plus, ${String(PHOTOS_PAR_ENVOI)} photos par envoi.`}
      </Texte>
      {bilan && bilan.ajoutees > 0 ? (
        <Texte variante="legende" couleur="succes">
          {bilan.ajoutees === 1 ? '1 photo ajoutée.' : `${String(bilan.ajoutees)} photos ajoutées.`}
        </Texte>
      ) : null}
      {erreur ? (
        <Texte variante="legende" couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
      {refus.map((r, i) => (
        <Texte key={`${r.nom}-${String(i)}`} variante="legende" couleur="erreur">
          {`${r.nom} : ${r.message}`}
        </Texte>
      ))}
    </>
  );
}
