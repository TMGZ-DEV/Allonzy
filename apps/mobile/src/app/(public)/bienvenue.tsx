import { NOM_APPLICATION } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Bouton,
  Ecran,
  GrandDessinMer,
  GrandDessinMontagnes,
  GrandDessinTram,
  GrandPolaroid,
  Lien,
  Tampon,
  Texte,
} from '../../composants';
import { theme } from '../../theme';

const [adhesif1, adhesif2, adhesif3] = theme.rotations.adhesifs;
const [penche1, penche2, penche3] = theme.rotations.polaroids;
const [haut1, haut2, haut3] = theme.rotations.decalages;

/**
 * Premier écran sans session (maquette « 1 · Bienvenue »). Apple et Google sont dessinés mais pas
 * encore actifs : leur connexion attend les comptes développeur (ticket 205, `session/ConnexionApple` et
 * `ConnexionGoogle`). L'e-mail est le seul moyen de se connecter d'ici là.
 */
export default function Bienvenue() {
  const router = useRouter();
  const [bientot, setBientot] = useState(false);
  const annoncer = () => {
    setBientot(true);
  };

  return (
    <Ecran ecart="e14" bas="e20">
      <Affiche />
      <Texte
        variante="affiche"
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1}
      >
        {NOM_APPLICATION}
      </Texte>
      <Texte variante="accroche">Organise tes voyages entre amis, au même endroit.</Texte>
      <View style={{ marginTop: 'auto', gap: theme.espacements.e10 }}>
        {bientot ? (
          <Texte variante="detailFort" accessibilityRole="alert" style={{ textAlign: 'center' }}>
            Bientôt disponible : continue avec un e-mail.
          </Texte>
        ) : null}
        <Bouton libelle="Continuer avec Apple" taille="grand" onPress={annoncer} />
        <Bouton
          libelle="Continuer avec Google"
          taille="grand"
          variante="contour"
          onPress={annoncer}
        />
        <Lien
          libelle="Continuer avec un e-mail"
          onPress={() => {
            router.push('/connexion');
          }}
        />
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            columnGap: theme.espacements.e8,
          }}
        >
          <Lien
            ton="discret"
            libelle="Confidentialité"
            onPress={() => {
              router.push('/confidentialite');
            }}
          />
          <Texte variante="mention" couleur="texteSecondaire">
            ·
          </Texte>
          <Lien
            ton="discret"
            libelle="Conditions d’utilisation"
            onPress={() => {
              router.push('/conditions');
            }}
          />
        </View>
      </View>
    </Ecran>
  );
}

/** Carton corail : trois polaroïds de voyage, un mot manuscrit et un tampon. Décoratif. */
function Affiche() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height: theme.tailles.affiche,
        borderRadius: theme.rayons.affiche,
        backgroundColor: theme.couleurs.corail,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.espacements.e12,
        overflow: 'hidden',
      }}
    >
      <GrandPolaroid
        legende="Lisbonne"
        rotation={penche1}
        decalage={haut1}
        adhesif={{ couleur: 'adhesifJaune', rotation: adhesif1 }}
      >
        <GrandDessinTram />
      </GrandPolaroid>
      <GrandPolaroid
        legende="Les Arcs"
        rotation={penche2}
        decalage={haut2}
        adhesif={{ couleur: 'adhesifLilas', rotation: adhesif2 }}
      >
        <GrandDessinMontagnes />
      </GrandPolaroid>
      <GrandPolaroid
        legende="Bretagne"
        rotation={penche3}
        decalage={haut3}
        adhesif={{ couleur: 'adhesifMenthe', rotation: adhesif3 }}
      >
        <GrandDessinMer />
      </GrandPolaroid>
      <Texte
        variante="motAffiche"
        maxFontSizeMultiplier={1}
        style={{
          position: 'absolute',
          bottom: theme.tailles.affichePied,
          left: theme.rayons.onglet,
          transform: [{ rotate: theme.rotations.affiche }],
        }}
      >
        on part où ?
      </Texte>
      <Tampon
        grand
        lignes={['BON', 'VOYAGE']}
        style={{
          position: 'absolute',
          top: theme.espacements.e14,
          right: theme.espacements.e16,
        }}
      />
    </View>
  );
}
