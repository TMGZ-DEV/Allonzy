import { formaterMontant } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Bouton,
  Carte,
  Confirmation,
  ElementListe,
  Ecran,
  Retour,
  Tampon,
  Texte,
} from '../../../../composants';
import { jourLong } from '../../../../dates';
import {
  EtatRequete,
  useDepense,
  useMoi,
  useSupprimerDepense,
  useTirerPourRafraichir,
} from '../../../../donnees';
import { moiEnDernier, useAvatars } from '../../../../membres';
import { theme } from '../../../../theme';

/** Au-delà, le montant passe à la taille d'un titre pour rester sur une ligne. */
const MONTANT_GEANT_MAX = 9;

/**
 * Détail d'une dépense du groupe (maquette « 15 ») : titre, montant, payeur, date et part de chaque
 * participant. Son auteur et l'administrateur peuvent la modifier ou la supprimer, après
 * confirmation.
 */
export default function DetailDepense() {
  const { groupeId, depenseId } = useLocalSearchParams<{ groupeId: string; depenseId: string }>();
  const router = useRouter();
  const depense = useDepense(groupeId, depenseId);
  const moiId = useMoi().data?.id;
  const avatar = useAvatars(groupeId);
  const rafraichir = useTirerPourRafraichir(depense.refetch);
  const { mutateAsync: supprimerDepense } = useSupprimerDepense(groupeId, depenseId);
  const [confirmation, setConfirmation] = useState(false);

  function retourListe() {
    // Ouvert sans historique (lien direct) : retour à l'onglet Dépenses du groupe.
    if (router.canGoBack()) router.back();
    else router.replace(`/groupes/${groupeId}/depenses`);
  }

  return (
    <Ecran rafraichir={rafraichir} ecart="e14">
      <Retour libelle="Dépenses" onPress={retourListe} />
      <EtatRequete requete={depense}>
        {(d) => {
          const montant = formaterMontant(d.montantCentimes, d.devise);
          return (
            <>
              <Carte
                couleur="jaune"
                style={{ gap: theme.espacements.e4, padding: theme.espacements.e16 }}
              >
                <Texte variante="etiquette">Dépense</Texte>
                <Texte variante="titreGrandeCarte" accessibilityRole="header">
                  {d.titre}
                </Texte>
                <Texte variante={montant.length > MONTANT_GEANT_MAX ? 'titrePage' : 'montantGeant'}>
                  {montant}
                </Texte>
                <Texte
                  variante="courant"
                  couleur="texteSurCouleur"
                  style={{ paddingRight: theme.tailles.tampon }}
                >
                  {`Payé par ${avatar(d.payeur).nom} · ${jourLong(d.date)}`}
                </Texte>
                <Tampon
                  lignes={['PARTS', 'ÉGALES']}
                  couleur="bleu"
                  style={{
                    position: 'absolute',
                    bottom: theme.espacements.e14,
                    right: theme.espacements.e14,
                  }}
                />
              </Carte>
              <Texte variante="titreSection" accessibilityRole="header">
                {`Participants · ${String(d.participants.length)}`}
              </Texte>
              <View>
                {moiEnDernier(d.participants, moiId).map((p) => {
                  const qui = avatar(p);
                  return (
                    <ElementListe
                      key={p.utilisateurId}
                      hauteur="participant"
                      titre={qui.nom}
                      gauche={<Avatar {...qui} />}
                      droite={<Texte>{formaterMontant(p.partCentimes, d.devise)}</Texte>}
                    />
                  );
                })}
              </View>
              {d.peutModifier ? (
                <View
                  style={{ flexDirection: 'row', gap: theme.espacements.e10, marginTop: 'auto' }}
                >
                  <Bouton
                    libelle="Modifier"
                    icone="crayon"
                    style={{ flex: 1 }}
                    onPress={() => {
                      router.push(`/modifier-depense/${groupeId}/${depenseId}`);
                    }}
                  />
                  <Bouton
                    libelle="Supprimer"
                    icone="poubelle"
                    variante="danger"
                    style={{ flex: 1 }}
                    onPress={() => {
                      setConfirmation(true);
                    }}
                  />
                </View>
              ) : null}
            </>
          );
        }}
      </EtatRequete>
      <Confirmation
        visible={confirmation}
        onFermer={() => {
          setConfirmation(false);
        }}
        question="Supprimer cette dépense ?"
        consequence="Elle disparaîtra pour tout le groupe et les soldes seront recalculés."
        action={async () => {
          await supprimerDepense();
          retourListe();
        }}
      />
    </Ecran>
  );
}
