import {
  formaterMontant,
  formaterSolde,
  type ListeRemboursements,
  type ListeSoldes,
} from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Bouton,
  Carte,
  ElementListe,
  Ecran,
  EtatVide,
  Segments,
  SuppressionConfirmee,
  Texte,
} from '../../../../composants';
import { jourAffiche } from '../../../../dates';
import {
  EtatRequete,
  useDepenses,
  useMoi,
  useRembourser,
  useRemboursements,
  useSoldes,
  useTirerPourRafraichir,
} from '../../../../donnees';

type Vue = 'depenses' | 'soldes';

const VUES = [
  { valeur: 'depenses', libelle: 'Dépenses' },
  { valeur: 'soldes', libelle: 'Soldes' },
] as const;

/**
 * Onglet Dépenses du groupe, en deux vues : les dépenses (coût total du voyage, puis la plus
 * récente d'abord, avec l'ajout) et les soldes (celui de chaque membre, puis qui rembourse qui).
 */
export default function OngletDepenses() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [vue, setVue] = useState<Vue>('depenses');
  const depenses = useDepenses(id);
  const soldes = useSoldes(id);
  const remboursements = useRemboursements(id);
  const { refetch: relancerDepenses } = depenses;
  const { refetch: relancerSoldes } = soldes;
  const { refetch: relancerRemboursements } = remboursements;
  const rafraichir = useTirerPourRafraichir(
    useCallback(
      () =>
        vue === 'depenses'
          ? relancerDepenses()
          : Promise.all([relancerSoldes(), relancerRemboursements()]),
      [vue, relancerDepenses, relancerSoldes, relancerRemboursements],
    ),
  );
  const ajouter = () => {
    router.push(`/nouvelle-depense/${id}`);
  };
  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Dépenses</Texte>
      <Segments options={VUES} valeur={vue} onChange={setVue} />
      {vue === 'soldes' ? (
        <View>
          <EtatRequete requete={soldes}>{(liste) => <Soldes liste={liste} />}</EtatRequete>
          <Texte variante="titreSection">Remboursements</Texte>
          <EtatRequete requete={remboursements}>
            {(liste) => <Remboursements groupeId={id} liste={liste} />}
          </EtatRequete>
        </View>
      ) : (
        <EtatRequete requete={depenses}>
          {({ depenses: liste, devise, totalCentimes }) =>
            liste.length === 0 ? (
              <EtatVide
                titre="Aucune dépense"
                message="Ajoute la première dépense du voyage pour savoir qui doit quoi."
                action={{ libelle: 'Ajouter une dépense', onPress: ajouter }}
              />
            ) : (
              <View>
                <Carte
                  accessible
                  accessibilityLabel={`Coût total du voyage : ${formaterMontant(totalCentimes, devise)}`}
                >
                  <Texte variante="legende" couleur="texteSecondaire">
                    Coût total du voyage
                  </Texte>
                  <Texte variante="montant">{formaterMontant(totalCentimes, devise)}</Texte>
                </Carte>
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
 * rembourser. Le signe est toujours écrit, la couleur ne fait que le doubler. Tous à zéro : le
 * groupe affiche « Comptes soldés » (T04.7).
 */
function Soldes({ liste: { devise, soldes } }: { liste: ListeSoldes }) {
  const moiId = useMoi().data?.id;
  return (
    <View>
      {soldes.every((s) => s.soldeCentimes === 0) && (
        <Carte>
          <Texte variante="titreCarte" couleur="succes">
            Comptes soldés
          </Texte>
          <Texte variante="corps" couleur="texteSecondaire">
            {`Tout le monde est à ${formaterSolde(0, devise)}.`}
          </Texte>
        </Carte>
      )}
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

/**
 * Qui doit combien à qui, en un minimum de virements : une ligne « A doit X € à B » par virement,
 * tutoyée quand l'utilisateur connecté est concerné ; il peut alors le marquer effectué (T04.7).
 */
function Remboursements({
  groupeId,
  liste: { devise, remboursements },
}: {
  groupeId: string;
  liste: ListeRemboursements;
}) {
  const moiId = useMoi().data?.id;
  const marquage = useRembourser(groupeId);
  if (remboursements.length === 0) {
    return (
      <Texte variante="corps" couleur="texteSecondaire">
        Aucun remboursement à faire : les comptes sont soldés.
      </Texte>
    );
  }
  return (
    <View>
      {remboursements.map(({ de, a, montantCentimes }) => {
        const somme = formaterMontant(montantCentimes, devise);
        const phrase =
          de.utilisateurId === moiId
            ? `Tu dois ${somme} à ${a.pseudo}`
            : a.utilisateurId === moiId
              ? `${de.pseudo} te doit ${somme}`
              : `${de.pseudo} doit ${somme} à ${a.pseudo}`;
        const partis = [de, a].filter((m) => m.parti).map((m) => m.pseudo);
        const virement = { deId: de.utilisateurId, aId: a.utilisateurId, montantCentimes };
        return (
          <View key={`${de.utilisateurId}-${a.utilisateurId}`}>
            <ElementListe
              gauche={<Avatar nom={de.pseudo} />}
              titre={phrase}
              sousTitre={
                partis.length === 0
                  ? undefined
                  : `${partis.join(' et ')} ${partis.length > 1 ? 'ont' : 'a'} quitté le groupe`
              }
            />
            <SuppressionConfirmee
              autorisee={moiId === de.utilisateurId || moiId === a.utilisateurId}
              libelle="Marquer comme remboursé"
              question={`Marquer ce remboursement de ${somme} comme effectué ?`}
              consequence="Les soldes de tout le groupe seront mis à jour."
              confirmer="Oui, c’est remboursé"
              chargement={
                marquage.isPending &&
                marquage.variables.deId === virement.deId &&
                marquage.variables.aId === virement.aId
              }
              supprimer={async () => {
                await marquage.mutateAsync(virement);
              }}
            />
          </View>
        );
      })}
    </View>
  );
}
