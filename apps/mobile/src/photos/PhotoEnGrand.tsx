import { StatusBar } from 'expo-status-bar';
import { Image, Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BoutonRond, Texte, useHautEcran } from '../composants';
import { instantComplet } from '../dates';
import { theme } from '../theme';

interface Photo {
  url: string;
  /** « toi » ou le pseudo de l'auteur. */
  auteur: string;
  /** Instant ISO UTC de l'ajout. */
  creeLe: string;
}

/** « J'aime » de la photo ouverte (T07.8) : son état, l'action du cœur, et l'échec à montrer. */
interface Aime {
  aimee: boolean;
  basculer: () => void;
  erreur?: string;
}

interface PhotoEnGrandProps {
  photo: Photo | undefined;
  fermer: () => void;
  /** Absent (messagerie) : pas de cœur. */
  aime?: Aime;
}

/** Une photo entière sur fond noir, avec son auteur, le jour et l'heure (T07.2) ; absente : fermée. */
export function PhotoEnGrand({ photo, fermer, aime }: PhotoEnGrandProps) {
  return (
    <Modal
      visible={photo !== undefined}
      animationType="fade"
      // Android : la fenêtre passe sous les barres du système, `Detail` garde la zone sûre.
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={fermer}
    >
      {photo ? <Detail photo={photo} fermer={fermer} aime={aime} /> : null}
    </Modal>
  );
}

function Detail({ photo, fermer, aime }: PhotoEnGrandProps & { photo: Photo }) {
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
        accessibilityLabel={`Photo ajoutée par ${photo.auteur}`}
        // Photo entière, jamais recadrée : elle prend la place entre le bouton et la légende.
        resizeMode="contain"
        style={{ flex: 1, width: '100%', borderRadius: theme.rayons.liste }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.e12 }}>
        <View style={{ flex: 1 }}>
          <Texte variante="titreCarte" couleur="blanc">{`Ajoutée par ${photo.auteur}`}</Texte>
          <Texte variante="courant" couleur="pierre" style={{ paddingTop: theme.espacements.e4 }}>
            {instantComplet(photo.creeLe)}
          </Texte>
          {aime?.erreur ? (
            <Texte variante="detail" couleur="blanc" accessibilityRole="alert">
              {aime.erreur}
            </Texte>
          ) : null}
        </View>
        {aime ? (
          <BoutonRond
            icone={aime.aimee ? 'coeurPlein' : 'coeur'}
            annonce={aime.aimee ? 'Ne plus aimer la photo' : 'Aimer la photo'}
            fond="texteAttenue"
            couleur={aime.aimee ? 'corail' : 'blanc'}
            tailleIcone="normale"
            onPress={aime.basculer}
          />
        ) : null}
      </View>
    </View>
  );
}
