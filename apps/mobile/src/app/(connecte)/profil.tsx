import type { CentreInteret, UtilisateurConnecte } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Bouton,
  Confirmation,
  Ecran,
  EnTeteFormulaire,
  initiale,
  Menu,
  Retour,
  Texte,
} from '../../composants';
import {
  EtatRequete,
  messageErreur,
  useExporterDonnees,
  useModifierCentresInteret,
  useModifierProfil,
  useMoi,
  useSupprimerCompte,
  useTirerPourRafraichir,
} from '../../donnees';
import { CentresChoisis, ChoixCentres } from '../../profil/ChoixCentres';
import { partagerExport } from '../../profil/exportDonnees';
import { FormulaireProfil } from '../../profil/FormulaireProfil';
import { corpsSuppressionApple, estAnnulationApple } from '../../session/ConnexionApple';
import { useSession } from '../../session/session';
import { theme, type NomCouleur } from '../../theme';

/**
 * « Mon profil » (maquette « 8 ») : prénom, pseudo, bio, voyages (T01.5) et pays visités (T01.4),
 * centres d'intérêt (T01.3), puis liste personnelle, export des données (T15.7), textes légaux,
 * déconnexion et suppression du compte (T01.2). « Modifier mon profil » remplace le contenu par le
 * formulaire.
 */
export default function Profil() {
  const moi = useMoi();
  const [edition, setEdition] = useState(false);
  if (edition && moi.data) {
    return (
      <Edition
        utilisateur={moi.data}
        onFini={() => {
          setEdition(false);
        }}
      />
    );
  }
  return (
    <Lecture
      onModifier={() => {
        setEdition(true);
      }}
    />
  );
}

/** Formulaire du profil et de ses centres d'intérêt, enregistrés ensemble. */
function Edition({
  utilisateur,
  onFini,
}: {
  utilisateur: UtilisateurConnecte;
  onFini: () => void;
}) {
  const { mutateAsync: modifierProfil } = useModifierProfil();
  const { mutateAsync: modifierCentres } = useModifierCentresInteret();
  const [centres, setCentres] = useState<CentreInteret[]>(() => [...utilisateur.centresInteret]);
  return (
    <Ecran ecart="e14">
      <EnTeteFormulaire titre="Modifier mon profil" retour="Annuler" onRetour={onFini} />
      <FormulaireProfil
        valeursInitiales={{
          pseudo: utilisateur.pseudo,
          prenom: utilisateur.prenom ?? '',
          bio: utilisateur.bio ?? '',
        }}
        libelleEnvoi="Enregistrer"
        envoyer={async (profil) => {
          await modifierProfil(profil);
          const inchanges =
            centres.length === utilisateur.centresInteret.length &&
            centres.every((c) => utilisateur.centresInteret.includes(c));
          if (!inchanges) await modifierCentres({ centresInteret: centres });
          onFini();
        }}
      >
        <ChoixCentres selection={centres} onChange={setCentres} />
      </FormulaireProfil>
    </Ecran>
  );
}

function Lecture({ onModifier }: { onModifier: () => void }) {
  const router = useRouter();
  const { deconnecter } = useSession();
  const moi = useMoi();
  const rafraichir = useTirerPourRafraichir(moi.refetch);
  const { mutateAsync: supprimerCompte } = useSupprimerCompte(corpsSuppressionApple);
  const { mutateAsync: exporterDonnees, isPending: exportEnCours } = useExporterDonnees();
  const [aSupprimer, setASupprimer] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  /** Export (T15.7) : le fichier JSON rendu par l'API, proposé à la feuille de partage. */
  async function exporter() {
    setErreur(null);
    try {
      await partagerExport(await exporterDonnees());
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <Ecran rafraichir={rafraichir} bas="e20">
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: theme.espacements.e8,
        }}
      >
        <Retour
          libelle="Mes groupes"
          onPress={() => {
            router.dismissTo('/');
          }}
        />
        <Bouton libelle="Modifier mon profil" taille="petit" onPress={onModifier} />
      </View>
      <EtatRequete requete={moi}>
        {(utilisateur) => (
          <>
            <Identite utilisateur={utilisateur} />
            {utilisateur.bio ? <Texte variante="description">{utilisateur.bio}</Texte> : null}
            <View style={{ flexDirection: 'row', gap: theme.espacements.e10 }}>
              <Compteur
                couleur="jaune"
                nombre={utilisateur.voyages}
                libelle={utilisateur.voyages > 1 ? 'voyages' : 'voyage'}
              />
              <Compteur
                couleur="menthe"
                nombre={utilisateur.paysVisites}
                libelle={utilisateur.paysVisites > 1 ? 'pays visités' : 'pays visité'}
              />
            </View>
            <View style={{ paddingTop: theme.espacements.e2 }}>
              <Texte variante="titreSection" accessibilityRole="header">
                Centres d’intérêt
              </Texte>
            </View>
            <CentresChoisis centres={utilisateur.centresInteret} />
          </>
        )}
      </EtatRequete>
      <View style={{ paddingTop: theme.espacements.e2 }}>
        <Menu
          entrees={[
            {
              libelle: 'Ma liste personnelle',
              onPress: () => {
                router.push('/ma-liste');
              },
            },
            {
              libelle: 'Exporter mes données',
              chargement: exportEnCours,
              onPress: () => {
                void exporter();
              },
            },
            {
              libelle: 'Textes légaux',
              onPress: () => {
                router.push('/textes-legaux');
              },
            },
            {
              libelle: 'Se déconnecter',
              icone: 'deconnexion',
              onPress: () => {
                void deconnecter();
              },
            },
          ]}
        />
      </View>
      {erreur ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
      <Bouton
        libelle="Supprimer mon compte"
        variante="danger"
        taille="petit"
        onPress={() => {
          setASupprimer(true);
        }}
        style={{ marginTop: 'auto' }}
      />
      <Confirmation
        visible={aSupprimer}
        onFermer={() => {
          setASupprimer(false);
        }}
        question="Supprimer ton compte ?"
        consequence="Ton e-mail, ton prénom, ta bio, tes centres d’intérêt et ta photo seront effacés, tes connexions Google et Apple supprimées, et tu quitteras tous tes groupes. Tes dépenses et tes messages restent, sous le nom « Ancien membre ». C’est définitif."
        action={async () => {
          try {
            // En cas de succès, la session se ferme et l'écran de bienvenue remplace celui-ci.
            await supprimerCompte();
          } catch (err) {
            // Fenêtre d'Apple fermée : le compte reste, sans message d'erreur.
            if (!estAnnulationApple(err)) throw err;
          }
        }}
      />
    </Ecran>
  );
}

/** Grande initiale, prénom en titre et pseudo dessous ; sans prénom, le pseudo sert de titre. */
function Identite({ utilisateur }: { utilisateur: UtilisateurConnecte }) {
  const nom = utilisateur.prenom ?? utilisateur.pseudo;
  // Au-delà de quelques lettres, le titre de la maquette ne tient plus à côté du mot manuscrit.
  const court = Array.from(nom).length <= 6;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.e14 }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: theme.tailles.avatarProfil,
          height: theme.tailles.avatarProfil,
          borderRadius: theme.rayons.rond,
          borderWidth: theme.tailles.traitEpais,
          borderColor: theme.couleurs.encre,
          backgroundColor: theme.couleurs.jaune,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Texte variante="titreMessages" maxFontSizeMultiplier={1}>
          {initiale(nom)}
        </Texte>
      </View>
      <View style={{ flex: 1 }}>
        <Texte variante={court ? 'titreProfil' : 'titreGrandeCarte'} accessibilityRole="header">
          {nom}
        </Texte>
        {utilisateur.prenom ? (
          <Texte variante="courant" couleur="texteSecondaire">{`@${utilisateur.pseudo}`}</Texte>
        ) : null}
      </View>
      <Texte
        variante="motProfil"
        couleur="bleu"
        maxFontSizeMultiplier={1}
        importantForAccessibility="no"
        style={{ transform: [{ rotate: theme.rotations.mot }] }}
      >
        c’est toi !
      </Texte>
    </View>
  );
}

function Compteur({
  couleur,
  nombre,
  libelle,
}: {
  couleur: NomCouleur;
  nombre: number;
  libelle: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${String(nombre)} ${libelle}`}
      style={{
        flex: 1,
        backgroundColor: theme.couleurs[couleur],
        borderRadius: theme.rayons.carte,
        paddingVertical: theme.espacements.e12,
        paddingHorizontal: theme.espacements.e16,
      }}
    >
      <Texte variante="chiffre">{String(nombre)}</Texte>
      <Texte variante="bouton">{libelle}</Texte>
    </View>
  );
}
