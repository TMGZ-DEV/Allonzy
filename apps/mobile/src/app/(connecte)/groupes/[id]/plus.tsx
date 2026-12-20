import type { MembreGroupe } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ErreurClientApi } from '../../../../api';
import { Avatar, Bouton, Carte, ElementListe, Ecran, Texte } from '../../../../composants';
import {
  EtatRequete,
  useMembres,
  useMoi,
  useQuitterGroupe,
  useRetirerMembre,
  useTirerPourRafraichir,
  useTransfererAdmin,
} from '../../../../donnees';
import { ReglageNotifications } from '../../../../notifications/ReglageNotifications';

/**
 * Onglet Plus du groupe : inviter des membres, ouvrir la liste commune (T06.3), la galerie photo
 * (T07.1), la carte des activités (T10.1) et les disponibilités (T09.1), et voir les membres
 * actifs. L'administrateur peut retirer un autre membre, après confirmation (T02.3). Chacun peut
 * quitter le groupe, après confirmation (T02.6) ; l'administrateur seulement s'il est le dernier
 * membre. Sinon, il choisit d'abord dans la liste le membre à qui donner son rôle, avec
 * confirmation (T02.7). Chacun peut aussi couper les notifications du groupe (T11.0).
 */
export default function OngletPlus() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const membres = useMembres(id);
  const moiId = useMoi().data?.id;
  const rafraichir = useTirerPourRafraichir(membres.refetch);
  const { mutateAsync: retirerMembre, isPending: retrait } = useRetirerMembre(id);
  const { mutateAsync: quitterGroupe, isPending: depart } = useQuitterGroupe(id);
  const { mutateAsync: transfererAdmin, isPending: transfert } = useTransfererAdmin(id);
  const [aRetirer, setARetirer] = useState<MembreGroupe | null>(null);
  const [aQuitter, setAQuitter] = useState(false);
  /** Choix du nouvel administrateur en cours : la liste propose « Choisir » sur chaque membre. */
  const [choixAdmin, setChoixAdmin] = useState(false);
  const [aNommer, setANommer] = useState<MembreGroupe | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function retirer(membre: MembreGroupe) {
    setErreur(null);
    try {
      await retirerMembre(membre.utilisateurId);
      setARetirer(null);
    } catch (err) {
      // Déjà retiré (par un autre appareil) : la liste relue suffit, plus rien à confirmer.
      if (err instanceof ErreurClientApi && err.code === 'MEMBRE_INCONNU') {
        setARetirer(null);
        void membres.refetch();
      }
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  async function transferer(membre: MembreGroupe) {
    setErreur(null);
    try {
      await transfererAdmin(membre.utilisateurId);
      setANommer(null);
      setChoixAdmin(false);
    } catch (err) {
      // Membre parti ou rôle déjà perdu (autre appareil) : la liste relue montre l'état réel.
      if (err instanceof ErreurClientApi && (err.statut === 403 || err.statut === 404)) {
        setANommer(null);
        setChoixAdmin(false);
        void membres.refetch();
      }
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  async function quitter() {
    setErreur(null);
    try {
      await quitterGroupe();
      router.dismissTo('/');
    } catch (err) {
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Plus</Texte>
      <Bouton
        libelle="Inviter des membres"
        onPress={() => {
          router.push(`/inviter/${id}`);
        }}
      />
      <Bouton
        libelle="Liste commune"
        variante="contour"
        onPress={() => {
          router.push(`/liste/${id}`);
        }}
      />
      <Bouton
        libelle="Ma liste personnelle"
        variante="contour"
        onPress={() => {
          router.push('/ma-liste');
        }}
      />
      <Bouton
        libelle="Galerie photo"
        variante="contour"
        onPress={() => {
          router.push(`/galerie/${id}`);
        }}
      />
      <Bouton
        libelle="Carte des activités"
        variante="contour"
        onPress={() => {
          router.push(`/carte/${id}`);
        }}
      />
      <Bouton
        libelle="Disponibilités"
        variante="contour"
        onPress={() => {
          router.push(`/disponibilites/${id}`);
        }}
      />
      <ReglageNotifications groupeId={id} />
      <Texte variante="titreSection">Membres</Texte>
      <EtatRequete requete={membres}>
        {(liste) => {
          // L'interface suit le rôle renvoyé par l'API ; le serveur revérifie à chaque retrait.
          const suisAdmin = liste.some((m) => m.utilisateurId === moiId && m.role === 'ADMIN');
          const dernier = liste.length === 1;
          return (
            <View>
              {/* shortcut: avatar à initiales, en attendant les photos de profil. */}
              {liste.map((membre) => {
                const autre = suisAdmin && membre.utilisateurId !== moiId;
                const retirable = autre && !choixAdmin;
                const nommable = autre && choixAdmin;
                return (
                  <ElementListe
                    key={membre.utilisateurId}
                    titre={membre.pseudo}
                    sousTitre={membre.role === 'ADMIN' ? 'Administrateur' : undefined}
                    gauche={<Avatar nom={membre.pseudo} />}
                    droite={
                      retirable ? (
                        <Texte variante="corpsFort" couleur="erreur">
                          Retirer
                        </Texte>
                      ) : nommable ? (
                        <Texte variante="corpsFort" couleur="primaire">
                          Choisir
                        </Texte>
                      ) : undefined
                    }
                    onPress={
                      retirable
                        ? () => {
                            setErreur(null);
                            setAQuitter(false);
                            setARetirer(membre);
                          }
                        : nommable
                          ? () => {
                              setErreur(null);
                              setANommer(membre);
                            }
                          : undefined
                    }
                  />
                );
              })}
              {aRetirer ? (
                <Carte>
                  <Texte variante="corpsFort">{`Retirer ${aRetirer.pseudo} du groupe ?`}</Texte>
                  <Texte couleur="texteSecondaire">
                    Cette personne perdra aussitôt l’accès au groupe ; ses dépenses restent dans les
                    soldes.
                  </Texte>
                  <Bouton
                    libelle="Oui, retirer"
                    chargement={retrait}
                    onPress={() => {
                      void retirer(aRetirer);
                    }}
                  />
                  <Bouton
                    libelle="Annuler"
                    variante="contour"
                    onPress={() => {
                      setARetirer(null);
                    }}
                  />
                </Carte>
              ) : null}
              {aNommer ? (
                <Carte>
                  <Texte variante="corpsFort">{`Nommer ${aNommer.pseudo} administrateur ?`}</Texte>
                  <Texte couleur="texteSecondaire">
                    Tu deviendras simple membre : seule cette personne pourra ensuite ajouter ou
                    retirer des membres.
                  </Texte>
                  <Bouton
                    libelle="Oui, transférer"
                    chargement={transfert}
                    onPress={() => {
                      void transferer(aNommer);
                    }}
                  />
                  <Bouton
                    libelle="Annuler"
                    variante="contour"
                    onPress={() => {
                      setANommer(null);
                    }}
                  />
                </Carte>
              ) : null}
              {suisAdmin && !dernier ? (
                choixAdmin ? (
                  <View>
                    <Texte couleur="texteSecondaire">
                      Choisis dans la liste le membre qui deviendra administrateur.
                    </Texte>
                    <Bouton
                      libelle="Annuler le transfert"
                      variante="contour"
                      onPress={() => {
                        setErreur(null);
                        setANommer(null);
                        setChoixAdmin(false);
                      }}
                    />
                  </View>
                ) : (
                  <View>
                    <Texte couleur="texteSecondaire">
                      Pour quitter le groupe, transfère d’abord ton rôle d’administrateur à un autre
                      membre.
                    </Texte>
                    <Bouton
                      libelle="Transférer mon rôle"
                      variante="contour"
                      onPress={() => {
                        setErreur(null);
                        setARetirer(null);
                        setChoixAdmin(true);
                      }}
                    />
                  </View>
                )
              ) : aQuitter ? (
                <Carte>
                  <Texte variante="corpsFort">Quitter le groupe ?</Texte>
                  <Texte couleur="texteSecondaire">
                    {dernier
                      ? 'Tu es le dernier membre : le groupe et toutes ses données seront supprimés.'
                      : 'Tu perdras l’accès au groupe ; tes dépenses restent dans les soldes.'}
                  </Texte>
                  <Bouton
                    libelle="Oui, quitter"
                    chargement={depart}
                    onPress={() => {
                      void quitter();
                    }}
                  />
                  <Bouton
                    libelle="Annuler"
                    variante="contour"
                    onPress={() => {
                      setErreur(null);
                      setAQuitter(false);
                    }}
                  />
                </Carte>
              ) : (
                <Bouton
                  libelle="Quitter le groupe"
                  variante="contour"
                  onPress={() => {
                    setErreur(null);
                    setARetirer(null);
                    setAQuitter(true);
                  }}
                />
              )}
              {erreur ? (
                <Texte couleur="erreur" accessibilityRole="alert">
                  {erreur}
                </Texte>
              ) : null}
            </View>
          );
        }}
      </EtatRequete>
    </Ecran>
  );
}
