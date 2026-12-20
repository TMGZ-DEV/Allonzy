import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ErreurClientApi } from '../../api';
import { Avatar, Bouton, Carte, Ecran, Texte } from '../../composants';
import {
  EtatRequete,
  useExporterDonnees,
  useModifierProfil,
  useMoi,
  useSupprimerCompte,
  useTirerPourRafraichir,
} from '../../donnees';
import { CentresInteret } from '../../profil/CentresInteret';
import { partagerExport } from '../../profil/exportDonnees';
import { FormulaireProfil } from '../../profil/FormulaireProfil';
import { corpsSuppressionApple, estAnnulationApple } from '../../session/ConnexionApple';
import { useSession } from '../../session/session';
import { useTheme } from '../../theme';

/**
 * Écran « Mon profil » : avatar, pseudo, prénom, bio, nombres de voyages (T01.5) et de pays
 * visités (T01.4), centres d'intérêts (T01.3), leur modification (mode édition sur le même écran),
 * la déconnexion et la suppression du compte après confirmation (T01.2), l'export de mes données
 * et la politique de confidentialité (T15.7).
 */
export default function Profil() {
  const { deconnecter } = useSession();
  const moi = useMoi();
  const { mutateAsync: modifierProfil } = useModifierProfil();
  const rafraichir = useTirerPourRafraichir(moi.refetch);
  const router = useRouter();
  const theme = useTheme();
  const [edition, setEdition] = useState(false);
  const { mutateAsync: supprimerCompte, isPending: suppression } =
    useSupprimerCompte(corpsSuppressionApple);
  const [aSupprimer, setASupprimer] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const { mutateAsync: exporterDonnees, isPending: exportEnCours } = useExporterDonnees();

  const messageErreur = (err: unknown) =>
    err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.';

  async function supprimer() {
    setErreur(null);
    try {
      // En cas de succès, la session se ferme et l'écran de bienvenue remplace celui-ci.
      await supprimerCompte();
    } catch (err) {
      // Fenêtre d'Apple fermée : le compte reste, sans message d'erreur.
      if (!estAnnulationApple(err)) setErreur(messageErreur(err));
    }
  }

  /** Export (T15.7) : le fichier JSON rendu par l'API, proposé à la feuille de partage. */
  async function exporter() {
    setErreur(null);
    try {
      const donnees = await exporterDonnees();
      await partagerExport(donnees);
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <Ecran rafraichir={edition ? undefined : rafraichir}>
      <Texte variante="titreEcran">{edition ? 'Modifier mon profil' : 'Mon profil'}</Texte>
      <EtatRequete requete={moi}>
        {(utilisateur) =>
          edition ? (
            <>
              <FormulaireProfil
                valeursInitiales={{
                  pseudo: utilisateur.pseudo,
                  prenom: utilisateur.prenom ?? '',
                  bio: utilisateur.bio ?? '',
                }}
                libelleEnvoi="Enregistrer"
                envoyer={async (profil) => {
                  await modifierProfil(profil);
                  setEdition(false);
                }}
              />
              <Bouton
                libelle="Annuler"
                variante="contour"
                onPress={() => {
                  setEdition(false);
                }}
              />
            </>
          ) : (
            <>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.m }}
              >
                <Avatar nom={utilisateur.pseudo} />
                <View style={{ flex: 1, gap: theme.espacements.xs }}>
                  <Texte variante="corpsFort">{utilisateur.pseudo}</Texte>
                  {utilisateur.prenom ? (
                    <Texte couleur="texteSecondaire">{utilisateur.prenom}</Texte>
                  ) : null}
                </View>
              </View>
              {utilisateur.bio ? <Texte>{utilisateur.bio}</Texte> : null}
              <View style={{ flexDirection: 'row', gap: theme.espacements.m }}>
                <Carte style={{ flex: 1 }}>
                  <Texte variante="titreSection">{String(utilisateur.voyages)}</Texte>
                  <Texte couleur="texteSecondaire">
                    {utilisateur.voyages > 1 ? 'voyages' : 'voyage'}
                  </Texte>
                </Carte>
                <Carte style={{ flex: 1 }}>
                  <Texte variante="titreSection">{String(utilisateur.paysVisites)}</Texte>
                  <Texte couleur="texteSecondaire">
                    {utilisateur.paysVisites > 1 ? 'pays visités' : 'pays visité'}
                  </Texte>
                </Carte>
              </View>
              <Bouton
                libelle="Modifier mon profil"
                onPress={() => {
                  setEdition(true);
                }}
              />
              <CentresInteret centresInteret={utilisateur.centresInteret} />
            </>
          )
        }
      </EtatRequete>
      {edition ? null : (
        <>
          <Bouton
            libelle="Ma liste personnelle"
            variante="contour"
            onPress={() => {
              router.push('/ma-liste');
            }}
          />
          <Bouton
            libelle="Exporter mes données"
            variante="contour"
            chargement={exportEnCours}
            onPress={() => {
              void exporter();
            }}
          />
          <Bouton
            libelle="Politique de confidentialité"
            variante="contour"
            onPress={() => {
              router.push('/confidentialite');
            }}
          />
          <Bouton
            libelle="Conditions d’utilisation"
            variante="contour"
            onPress={() => {
              router.push('/conditions');
            }}
          />
          <Bouton
            libelle="Se déconnecter"
            variante="contour"
            onPress={() => {
              void deconnecter();
            }}
          />
          {aSupprimer ? (
            <Carte>
              <Texte variante="corpsFort">Supprimer ton compte ?</Texte>
              <Texte couleur="texteSecondaire">
                Ton e-mail, ton prénom, ta bio, tes centres d’intérêts et ta photo seront effacés,
                tes connexions Google et Apple supprimées, et tu quitteras tous tes groupes. Tes
                dépenses et tes messages restent, sous le nom « Ancien membre ». C’est définitif.
              </Texte>
              <Bouton
                libelle="Oui, supprimer mon compte"
                chargement={suppression}
                onPress={() => {
                  void supprimer();
                }}
              />
              <Bouton
                libelle="Annuler"
                variante="contour"
                onPress={() => {
                  setErreur(null);
                  setASupprimer(false);
                }}
              />
            </Carte>
          ) : (
            <Bouton
              libelle="Supprimer mon compte"
              variante="contour"
              onPress={() => {
                setASupprimer(true);
              }}
            />
          )}
          {erreur ? (
            <Texte couleur="erreur" accessibilityRole="alert">
              {erreur}
            </Texte>
          ) : null}
          {__DEV__ ? (
            <Bouton
              libelle="Catalogue des composants"
              variante="contour"
              onPress={() => {
                router.push('/demo');
              }}
            />
          ) : null}
        </>
      )}
    </Ecran>
  );
}
