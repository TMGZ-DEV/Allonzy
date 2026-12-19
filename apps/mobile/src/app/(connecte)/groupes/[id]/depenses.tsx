import { formaterMontant } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { Bouton, ElementListe, Ecran, EtatVide, Texte } from '../../../../composants';
import { jourAffiche } from '../../../../dates';
import { EtatRequete, useDepenses, useTirerPourRafraichir } from '../../../../donnees';

/** Onglet Dépenses du groupe : ajouter une dépense et voir celles du groupe, la plus récente d'abord. */
export default function OngletDepenses() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const depenses = useDepenses(id);
  const rafraichir = useTirerPourRafraichir(depenses.refetch);
  const ajouter = () => {
    router.push(`/nouvelle-depense/${id}`);
  };
  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Dépenses</Texte>
      <EtatRequete requete={depenses}>
        {({ depenses: liste }) =>
          liste.length === 0 ? (
            <EtatVide
              titre="Aucune dépense"
              message="Ajoute la première dépense du voyage pour savoir qui doit quoi."
              action={{ libelle: 'Ajouter une dépense', onPress: ajouter }}
            />
          ) : (
            <View>
              <Bouton libelle="Ajouter une dépense" onPress={ajouter} />
              {liste.map((depense) => (
                <ElementListe
                  key={depense.id}
                  titre={depense.titre}
                  sousTitre={`Payé par ${depense.payeur.pseudo} · ${jourAffiche(depense.date)}`}
                  onPress={() => {
                    router.push(`/depense/${id}/${depense.id}`);
                  }}
                  droite={
                    <Texte variante="corpsFort">
                      {formaterMontant(depense.montantCentimes, depense.devise)}
                    </Texte>
                  }
                />
              ))}
            </View>
          )
        }
      </EtatRequete>
    </Ecran>
  );
}
