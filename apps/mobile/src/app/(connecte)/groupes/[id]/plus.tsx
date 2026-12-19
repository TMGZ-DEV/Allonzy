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
  useRetirerMembre,
  useTirerPourRafraichir,
} from '../../../../donnees';

/**
 * Onglet Plus du groupe : inviter des membres et voir les membres actifs. L'administrateur
 * peut retirer un autre membre, après confirmation (T02.3).
 */
export default function OngletPlus() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const membres = useMembres(id);
  const moiId = useMoi().data?.id;
  const rafraichir = useTirerPourRafraichir(membres.refetch);
  const { mutateAsync: retirerMembre, isPending: retrait } = useRetirerMembre(id);
  const [aRetirer, setARetirer] = useState<MembreGroupe | null>(null);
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

  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Plus</Texte>
      <Bouton
        libelle="Inviter des membres"
        onPress={() => {
          router.push(`/inviter/${id}`);
        }}
      />
      <Texte variante="titreSection">Membres</Texte>
      <EtatRequete requete={membres}>
        {(liste) => {
          // L'interface suit le rôle renvoyé par l'API ; le serveur revérifie à chaque retrait.
          const suisAdmin = liste.some((m) => m.utilisateurId === moiId && m.role === 'ADMIN');
          return (
            <View>
              {/* shortcut: avatar à initiales, en attendant les photos de profil. */}
              {liste.map((membre) => {
                const retirable = suisAdmin && membre.utilisateurId !== moiId;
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
                      ) : undefined
                    }
                    onPress={
                      retirable
                        ? () => {
                            setErreur(null);
                            setARetirer(membre);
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
