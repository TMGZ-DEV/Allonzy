import { formaterMontant } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ErreurClientApi } from '../../../../api';
import { Avatar, Bouton, Carte, ElementListe, Ecran, Texte } from '../../../../composants';
import { jourAffiche } from '../../../../dates';
import {
  EtatRequete,
  useDepense,
  useMoi,
  useSupprimerDepense,
  useTirerPourRafraichir,
} from '../../../../donnees';

/**
 * Détail d'une dépense du groupe : titre, montant, payeur, date et part de chaque participant.
 * L'utilisateur connecté y est nommé « toi ». Son auteur et l'administrateur peuvent la
 * modifier ou la supprimer, après confirmation.
 */
export default function DetailDepense() {
  const { groupeId, depenseId } = useLocalSearchParams<{ groupeId: string; depenseId: string }>();
  const router = useRouter();
  const depense = useDepense(groupeId, depenseId);
  const moiId = useMoi().data?.id;
  const rafraichir = useTirerPourRafraichir(depense.refetch);
  const nom = (utilisateurId: string, pseudo: string) => (utilisateurId === moiId ? 'toi' : pseudo);
  const { mutateAsync: supprimerDepense, isPending: suppression } = useSupprimerDepense(
    groupeId,
    depenseId,
  );
  const [confirmation, setConfirmation] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  function retourListe() {
    // Ouvert sans historique (lien direct) : retour à l'onglet Dépenses du groupe.
    if (router.canGoBack()) router.back();
    else router.replace(`/groupes/${groupeId}/depenses`);
  }

  async function supprimer() {
    setErreur(null);
    try {
      await supprimerDepense();
      retourListe();
    } catch (err) {
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  return (
    <Ecran rafraichir={rafraichir}>
      <Bouton libelle="‹ Dépenses" variante="contour" onPress={retourListe} />
      <EtatRequete requete={depense}>
        {(d) => (
          <View>
            <Texte variante="titreEcran" numberOfLines={1}>
              {d.titre}
            </Texte>
            <Texte variante="montant">{formaterMontant(d.montantCentimes, d.devise)}</Texte>
            <Texte couleur="texteSecondaire">
              {`Payé par ${nom(d.payeur.utilisateurId, d.payeur.pseudo)} · ${jourAffiche(d.date)}`}
            </Texte>
            <Texte variante="titreSection">{`Participants (${String(d.participants.length)})`}</Texte>
            {d.participants.map((p) => {
              const affiche = nom(p.utilisateurId, p.pseudo);
              return (
                <ElementListe
                  key={p.utilisateurId}
                  titre={affiche.charAt(0).toUpperCase() + affiche.slice(1)}
                  gauche={<Avatar nom={p.pseudo} />}
                  droite={
                    <Texte variante="corpsFort">{formaterMontant(p.partCentimes, d.devise)}</Texte>
                  }
                />
              );
            })}
            {d.peutModifier ? (
              confirmation ? (
                <Carte>
                  <Texte variante="corpsFort">Supprimer cette dépense ?</Texte>
                  <Texte couleur="texteSecondaire">
                    Elle disparaîtra pour tout le groupe et les soldes seront recalculés.
                  </Texte>
                  <Bouton
                    libelle="Oui, supprimer"
                    chargement={suppression}
                    onPress={() => {
                      void supprimer();
                    }}
                  />
                  <Bouton
                    libelle="Annuler"
                    variante="contour"
                    onPress={() => {
                      setConfirmation(false);
                    }}
                  />
                </Carte>
              ) : (
                <>
                  <Bouton
                    libelle="Modifier"
                    variante="secondaire"
                    onPress={() => {
                      router.push(`/modifier-depense/${groupeId}/${depenseId}`);
                    }}
                  />
                  <Bouton
                    libelle="Supprimer"
                    variante="contour"
                    onPress={() => {
                      setConfirmation(true);
                    }}
                  />
                </>
              )
            ) : null}
            {erreur ? (
              <Texte couleur="erreur" accessibilityRole="alert">
                {erreur}
              </Texte>
            ) : null}
          </View>
        )}
      </EtatRequete>
    </Ecran>
  );
}
