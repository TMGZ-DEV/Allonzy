import type { PhotoGalerie } from '@allonzy/shared';
import { PHOTOS_PAR_ENVOI } from '@allonzy/shared';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, View } from 'react-native';

import { Bouton, Ecran, EtatVide, Texte } from '../../../composants';
import {
  type BilanEnvoi,
  EtatRequete,
  useAjouterPhotos,
  useGalerie,
  useTirerPourRafraichir,
} from '../../../donnees';
import { trierSelection, type Refus } from '../../../galerie/preparation';
import { useSalonGroupe } from '../../../temps-reel';
import { useTheme } from '../../../theme';

/**
 * Galerie photo du groupe (T07.1), ouverte depuis l'onglet Plus : la même pour tous ses membres.
 * « Ajouter des photos » ouvre la photothèque (10 photos au plus) ; les photos des autres membres
 * arrivent par le temps réel.
 */
export default function EcranGalerie() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const galerie = useGalerie(id);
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
            <Grille photos={photos} />
          )
        }
      </EtatRequete>
    </Ecran>
  );
}

/** Grille de trois colonnes, la photo la plus récente en premier. */
function Grille({ photos }: { photos: PhotoGalerie[] }) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginHorizontal: -theme.espacements.xs / 2,
      }}
    >
      {photos.map((photo, rang) => (
        <View key={photo.id} style={{ width: '33.333%', padding: theme.espacements.xs / 2 }}>
          <Image
            source={{ uri: photo.url }}
            accessibilityLabel={`Photo ${String(rang + 1)} sur ${String(photos.length)}`}
            resizeMode="cover"
            style={{
              aspectRatio: 1,
              borderRadius: theme.rayons.petit,
              backgroundColor: theme.couleurs.surfaceAlt,
            }}
          />
        </View>
      ))}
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
