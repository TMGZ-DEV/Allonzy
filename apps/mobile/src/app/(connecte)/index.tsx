import { classerGroupes, type Groupe } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Bouton,
  BoutonRond,
  ChampSaisie,
  DessinMer,
  Ecran,
  initiale,
  PileAvatars,
  Polaroid,
  Tampon,
  Texte,
} from '../../composants';
import { aujourdhui, moisAffiche, periodeAffichee } from '../../dates';
import {
  EtatRequete,
  useMembres,
  useMesGroupes,
  useMoi,
  useTirerPourRafraichir,
} from '../../donnees';
import { chercherGroupes, destination, lignesTampon } from '../../groupes/affichage';
import { useAvatars } from '../../membres';
import { theme, type NomCouleur } from '../../theme';

/** Couleurs des voyages à venir après le premier, qui est toujours en corail. */
const COULEURS_SUIVANTS: readonly NomCouleur[] = ['lilas', 'menthe', 'rose', 'jaune'];

/**
 * Écran racine « Mes groupes » (maquette « 7 ») : le prochain voyage mis en avant, les autres à
 * venir, puis les terminés, selon le jour de l'appareil. Toucher un groupe ouvre ses onglets.
 */
export default function MesGroupes() {
  const router = useRouter();
  const groupes = useMesGroupes();
  const rafraichir = useTirerPourRafraichir(groupes.refetch);
  /** Recherche dans les voyages terminés ; `null` quand elle est fermée. */
  const [recherche, setRecherche] = useState<string | null>(null);
  // Sans voyage terminé (groupe quitté entre-temps), la recherche n'a plus de champ ni de croix.
  const enRecherche =
    recherche !== null && classerGroupes(groupes.data ?? [], aujourdhui()).termines.length > 0;

  return (
    <Ecran
      rafraichir={rafraichir}
      // Caché pendant la recherche : il prendrait la place des résultats au-dessus du clavier.
      pied={
        enRecherche ? undefined : (
          <Bouton
            libelle="Créer un groupe"
            icone="plus"
            taille="grand"
            onPress={() => {
              router.push('/nouveau-groupe');
            }}
          />
        )
      }
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Texte variante="enseigne">Allonzy</Texte>
        <AvatarProfil />
      </View>
      <Texte variante="titreAccueil" accessibilityRole="header">
        Mes groupes
      </Texte>
      <EtatRequete
        requete={groupes}
        vide={{
          estVide: (liste) => liste.length === 0,
          titre: "Aucun voyage pour l'instant",
          message: "Crée un groupe ou rejoins tes amis en ouvrant leur lien d'invitation.",
        }}
      >
        {(liste) => {
          const { aVenirEtEnCours, termines } = classerGroupes(liste, aujourdhui());
          const trouves = chercherGroupes(termines, recherche ?? '');
          const [prochain, ...suivants] = aVenirEtEnCours;
          return (
            <>
              {prochain ? (
                <>
                  <TitreSection titre="À venir et en cours" marge={theme.espacements.e2} />
                  <CarteProchain groupe={prochain} />
                  {suivants.map((groupe, i) => (
                    <CarteGroupe
                      key={groupe.id}
                      groupe={groupe}
                      couleur={COULEURS_SUIVANTS[i % COULEURS_SUIVANTS.length] ?? 'lilas'}
                    />
                  ))}
                </>
              ) : null}
              {termines.length > 0 ? (
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <TitreSection titre="Terminés" marge={theme.espacements.e6} />
                  <BoutonRond
                    icone={recherche === null ? 'loupe' : 'fermer'}
                    annonce={
                      recherche === null
                        ? 'Chercher dans les voyages terminés'
                        : 'Fermer la recherche'
                    }
                    onPress={() => {
                      setRecherche(recherche === null ? '' : null);
                    }}
                  />
                </View>
              ) : null}
              {termines.length > 0 && recherche !== null ? (
                <ChampSaisie
                  libelle="Chercher un voyage"
                  placeholder="Nom, ville, pays ou année"
                  value={recherche}
                  onChangeText={setRecherche}
                  autoFocus
                  autoCorrect={false}
                  returnKeyType="search"
                />
              ) : null}
              {termines.length > 0 && trouves.length === 0 ? (
                <Texte variante="courant" accessibilityLiveRegion="polite">
                  Aucun voyage trouvé
                </Texte>
              ) : null}
              {trouves.map((groupe) => (
                <CarteGroupe key={groupe.id} groupe={groupe} couleur="sable" termine />
              ))}
            </>
          );
        }}
      </EtatRequete>
    </Ecran>
  );
}

function TitreSection({ titre, marge }: { titre: string; marge: number }) {
  // Marge portée par une vue : le style du titre a déjà la sienne, pour les accents.
  return (
    <View style={{ paddingTop: marge }}>
      <Texte variante="titreSection" accessibilityRole="header">
        {titre}
      </Texte>
    </View>
  );
}

/** Pastille de l'utilisateur, en haut à droite : ouvre « Mon profil ». */
function AvatarProfil() {
  const router = useRouter();
  const moi = useMoi().data;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mon profil"
      onPress={() => {
        router.push('/profil');
      }}
      style={({ pressed }) => ({
        width: theme.tailles.avatarMoi,
        height: theme.tailles.avatarMoi,
        borderRadius: theme.rayons.rond,
        borderWidth: theme.tailles.traitEpais,
        borderColor: theme.couleurs.encre,
        backgroundColor: theme.couleurs.jaune,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <Texte variante="boutonGrand" maxFontSizeMultiplier={1}>
        {initiale(moi?.prenom ?? moi?.pseudo ?? '')}
      </Texte>
    </Pressable>
  );
}

/** Le prochain voyage (ou celui en cours) : grande carte corail, ses membres et son tampon. */
function CarteProchain({ groupe }: { groupe: Groupe }) {
  const router = useRouter();
  const membres = useMembres(groupe.id).data ?? [];
  const avatar = useAvatars(groupe.id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Ouvre le groupe"
      onPress={() => {
        router.push(`/groupes/${groupe.id}`);
      }}
      style={({ pressed }) => ({
        backgroundColor: theme.couleurs.corail,
        borderRadius: theme.rayons.carte,
        padding: theme.espacements.e16,
        gap: theme.espacements.e4,
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <Texte variante="etiquette">{destination(groupe)}</Texte>
      <Texte variante="titreGrandeCarte">{groupe.nom}</Texte>
      <Texte variante="courant">{periodeAffichee(groupe.dateDebut, groupe.dateFin)}</Texte>
      <View
        style={{
          // Hauteur gardée pendant le chargement des membres : la page ne saute pas.
          minHeight: theme.tailles.avatar,
          marginTop: theme.espacements.e10,
        }}
      >
        {membres.length > 0 ? <PileAvatars membres={membres.map(avatar)} fond="corail" /> : null}
      </View>
      <Tampon
        lignes={lignesTampon(groupe)}
        style={{
          position: 'absolute',
          bottom: theme.espacements.e12,
          right: theme.espacements.e14,
        }}
      />
    </Pressable>
  );
}

/** Un autre voyage : à venir, sur sa couleur ; terminé, sur fond sable avec son polaroïd. */
function CarteGroupe({
  groupe,
  couleur,
  termine = false,
}: {
  groupe: Groupe;
  couleur: NomCouleur;
  termine?: boolean;
}) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Ouvre le groupe"
      onPress={() => {
        router.push(`/groupes/${groupe.id}`);
      }}
      style={({ pressed }) => ({
        backgroundColor: theme.couleurs[couleur],
        borderRadius: theme.rayons.carte,
        paddingVertical: theme.espacements.e14,
        paddingLeft: theme.espacements.e16,
        paddingRight: termine ? theme.espacements.e20 : theme.espacements.e16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.espacements.e12,
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <View style={{ flex: 1, gap: theme.espacements.e4 }}>
        <Texte variante="etiquette">{destination(groupe)}</Texte>
        <Texte variante="titreCarte">{groupe.nom}</Texte>
        <Texte variante="courant">
          {termine
            ? moisAffiche(groupe.dateDebut)
            : periodeAffichee(groupe.dateDebut, groupe.dateFin)}
        </Texte>
      </View>
      {termine ? (
        <Polaroid rotation={theme.rotations.termine}>
          <DessinMer />
        </Polaroid>
      ) : null}
    </Pressable>
  );
}
