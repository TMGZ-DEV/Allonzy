import { formaterMontant, formaterSolde, type ListeSoldes } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Bouton,
  ElementListe,
  Ecran,
  EtatVide,
  Segments,
  Texte,
} from '../../../../composants';
import { jourAffiche } from '../../../../dates';
import {
  EtatRequete,
  useDepenses,
  useMoi,
  useSoldes,
  useTirerPourRafraichir,
} from '../../../../donnees';

type Vue = 'depenses' | 'soldes';

const VUES = [
  { valeur: 'depenses', libelle: 'Dépenses' },
  { valeur: 'soldes', libelle: 'Soldes' },
] as const;

/**
 * Onglet Dépenses du groupe, en deux vues : les dépenses (la plus récente d'abord, avec l'ajout)
 * et le solde de chaque membre.
 */
export default function OngletDepenses() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [vue, setVue] = useState<Vue>('depenses');
  const depenses = useDepenses(id);
  const soldes = useSoldes(id);
  const relancerVue = vue === 'depenses' ? depenses.refetch : soldes.refetch;
  const rafraichir = useTirerPourRafraichir(useCallback(() => relancerVue(), [relancerVue]));
  const ajouter = () => {
    router.push(`/nouvelle-depense/${id}`);
  };
  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Dépenses</Texte>
      <Segments options={VUES} valeur={vue} onChange={setVue} />
      {vue === 'soldes' ? (
        <EtatRequete requete={soldes}>{(liste) => <Soldes liste={liste} />}</EtatRequete>
      ) : (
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
      )}
    </Ecran>
  );
}

/**
 * Solde de chaque membre, dans l'ordre d'arrivée : positif, il doit recevoir ; négatif, il doit
 * rembourser. Le signe est toujours écrit, la couleur ne fait que le doubler.
 */
function Soldes({ liste: { devise, soldes } }: { liste: ListeSoldes }) {
  const moiId = useMoi().data?.id;
  if (soldes.every((s) => s.soldeCentimes === 0)) {
    return (
      <EtatVide
        titre="Tout le monde est à 0 €"
        message="Les soldes bougent dès qu’une dépense est ajoutée."
      />
    );
  }
  return (
    <View>
      {soldes.map((s) => {
        const moi = s.utilisateurId === moiId;
        const sens =
          s.soldeCentimes > 0
            ? 'doit recevoir'
            : s.soldeCentimes < 0
              ? 'doit rembourser'
              : 'à jour';
        return (
          <ElementListe
            key={s.utilisateurId}
            gauche={<Avatar nom={s.pseudo} />}
            titre={moi ? 'Toi' : s.pseudo}
            sousTitre={s.parti ? `A quitté le groupe · ${sens}` : sens}
            droite={
              <Texte
                variante="corpsFort"
                couleur={
                  s.soldeCentimes > 0
                    ? 'succes'
                    : s.soldeCentimes < 0
                      ? 'erreur'
                      : 'texteSecondaire'
                }
              >
                {formaterSolde(s.soldeCentimes, devise)}
              </Texte>
            }
          />
        );
      })}
    </View>
  );
}
