import { formaterMontant } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { Avatar, Bouton, ElementListe, Ecran, Texte } from '../../../../composants';
import { jourAffiche } from '../../../../dates';
import { EtatRequete, useDepense, useMoi, useTirerPourRafraichir } from '../../../../donnees';

/**
 * Détail d'une dépense du groupe : titre, montant, payeur, date et part de chaque participant.
 * L'utilisateur connecté y est nommé « toi ».
 */
export default function DetailDepense() {
  const { groupeId, depenseId } = useLocalSearchParams<{ groupeId: string; depenseId: string }>();
  const router = useRouter();
  const depense = useDepense(groupeId, depenseId);
  const moiId = useMoi().data?.id;
  const rafraichir = useTirerPourRafraichir(depense.refetch);
  const nom = (utilisateurId: string, pseudo: string) => (utilisateurId === moiId ? 'toi' : pseudo);

  return (
    <Ecran rafraichir={rafraichir}>
      <Bouton
        libelle="‹ Dépenses"
        variante="contour"
        onPress={() => {
          // Ouvert sans historique (lien direct) : retour à l'onglet Dépenses du groupe.
          if (router.canGoBack()) router.back();
          else router.replace(`/groupes/${groupeId}/depenses`);
        }}
      />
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
          </View>
        )}
      </EtatRequete>
    </Ecran>
  );
}
