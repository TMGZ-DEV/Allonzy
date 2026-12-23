import {
  formaterMontant,
  formaterSolde,
  type ListeRemboursements,
  type ListeSoldes,
} from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Bouton,
  Carte,
  Confirmation,
  ElementListe,
  Ecran,
  EnTetePage,
  EtatVide,
  Segments,
  Texte,
} from '../../../../composants';
import { jourCourt } from '../../../../dates';
import {
  EtatRequete,
  useDepenses,
  useGroupe,
  useMembres,
  useMoi,
  useRembourser,
  useRemboursements,
  useSoldes,
  useTirerPourRafraichir,
} from '../../../../donnees';
import { useAvatars } from '../../../../membres';
import { useGroupeCourant } from '../../../../groupes/courant';
import { theme } from '../../../../theme';

type Vue = 'depenses' | 'soldes';

const VUES = [
  { valeur: 'depenses', libelle: 'Dépenses' },
  { valeur: 'soldes', libelle: 'Soldes' },
] as const;

/**
 * Onglet Dépenses du groupe (maquette « 11 »), en deux vues : les dépenses (coût total du voyage,
 * puis la plus récente d'abord) et les soldes (chaque membre, puis qui rembourse qui).
 */
export default function OngletDepenses() {
  const id = useGroupeCourant();
  const router = useRouter();
  const [vue, setVue] = useState<Vue>('depenses');
  const groupe = useGroupe(id);
  const nombreMembres = useMembres(id).data?.length ?? 0;
  const avatar = useAvatars(id);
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
    <Ecran rafraichir={rafraichir} onglet>
      <EnTetePage surtitre={groupe?.nom ?? ''} titre="Dépenses" />
      <Segments options={VUES} valeur={vue} onChange={setVue} />
      {vue === 'soldes' ? (
        <View style={{ gap: theme.espacements.e10 }}>
          <EtatRequete requete={soldes}>
            {(liste) => <Soldes groupeId={id} liste={liste} />}
          </EtatRequete>
          <View style={{ paddingTop: theme.espacements.e4 }}>
            <Texte variante="titreSection" accessibilityRole="header">
              Remboursements
            </Texte>
          </View>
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
              <>
                <Carte
                  accessible
                  accessibilityLabel={`Coût total du voyage : ${formaterMontant(totalCentimes, devise)}`}
                  couleur="jaune"
                  style={{ paddingHorizontal: theme.espacements.e16, gap: theme.espacements.e2 }}
                >
                  <Texte variante="etiquette">Coût total du voyage</Texte>
                  <Texte variante="titrePage">{formaterMontant(totalCentimes, devise)}</Texte>
                  {nombreMembres > 0 ? (
                    <Texte variante="detail" couleur="texteSurCouleur">
                      {`soit ${formaterMontant(Math.round(totalCentimes / nombreMembres), devise)} par personne`}
                    </Texte>
                  ) : null}
                </Carte>
                <Bouton libelle="Ajouter une dépense" icone="plus" onPress={ajouter} />
                <View>
                  {liste.map((depense) => {
                    const payeur = avatar(depense.payeur);
                    return (
                      <ElementListe
                        key={depense.id}
                        hauteur="depense"
                        trait="bas"
                        gauche={<Avatar {...payeur} taille="ligne" />}
                        titre={depense.titre}
                        sousTitre={`Payé par ${payeur.nom} · ${jourCourt(depense.date)}`}
                        onPress={() => {
                          router.push(`/depense/${id}/${depense.id}`);
                        }}
                        droite={
                          <Texte variante="corpsFort">
                            {formaterMontant(depense.montantCentimes, depense.devise)}
                          </Texte>
                        }
                      />
                    );
                  })}
                </View>
              </>
            )
          }
        </EtatRequete>
      )}
    </Ecran>
  );
}

/**
 * Solde de chaque membre, du plus créditeur au plus débiteur : positif, il doit recevoir ; négatif,
 * il doit rembourser. Le signe est toujours écrit, la couleur ne fait que le doubler. Tous à zéro :
 * le groupe affiche « Comptes soldés » (T04.7).
 */
function Soldes({ groupeId, liste: { devise, soldes } }: { groupeId: string; liste: ListeSoldes }) {
  const avatar = useAvatars(groupeId);
  const tries = [...soldes].sort((a, b) => b.soldeCentimes - a.soldeCentimes);
  return (
    <>
      {soldes.every((s) => s.soldeCentimes === 0) && (
        <Carte couleur="menthe">
          <Texte variante="titreActivite">Comptes soldés</Texte>
          <Texte variante="courant" couleur="texteSurCouleur">
            {`Tout le monde est à ${formaterSolde(0, devise)}.`}
          </Texte>
        </Carte>
      )}
      <View>
        {tries.map((s) => {
          const membre = avatar(s);
          const sens =
            s.soldeCentimes > 0
              ? 'doit recevoir'
              : s.soldeCentimes < 0
                ? 'doit rembourser'
                : 'à jour';
          return (
            <ElementListe
              key={s.utilisateurId}
              hauteur="total"
              trait="bas"
              gauche={<Avatar {...membre} taille="ligne" />}
              titre={membre.nom}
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
    </>
  );
}

type Remboursement = ListeRemboursements['remboursements'][number];

/**
 * Qui doit combien à qui, en un minimum de virements. Ceux qui concernent l'utilisateur ont leur
 * carte, où il peut les marquer comme remboursés (T04.7) ; ceux des autres tiennent en une phrase.
 */
function Remboursements({
  groupeId,
  liste: { devise, remboursements },
}: {
  groupeId: string;
  liste: ListeRemboursements;
}) {
  const moiId = useMoi().data?.id;
  if (remboursements.length === 0) {
    return (
      <Texte couleur="texteSecondaire">
        Aucun remboursement à faire : les comptes sont soldés.
      </Texte>
    );
  }
  const meConcerne = ({ de, a }: Remboursement) =>
    de.utilisateurId === moiId || a.utilisateurId === moiId;
  const autres = remboursements.filter((r) => !meConcerne(r));
  return (
    <>
      {remboursements.filter(meConcerne).map((r) => (
        <MonRemboursement
          key={`${r.de.utilisateurId}-${r.a.utilisateurId}`}
          groupeId={groupeId}
          remboursement={r}
          devise={devise}
        />
      ))}
      {autres.length > 0 ? (
        <Texte variante="phrase" couleur="texteAttenue">
          {autres
            .map(
              ({ de, a, montantCentimes }) =>
                `${de.pseudo} doit ${formaterMontant(montantCentimes, devise)} à ${a.pseudo}`,
            )
            .join(' · ')}
        </Texte>
      ) : null}
      <Partis remboursements={remboursements} />
    </>
  );
}

/** Personnes parties du groupe qui restent dans les comptes. */
function Partis({ remboursements }: { remboursements: readonly Remboursement[] }) {
  const partis = new Map(
    remboursements
      .flatMap(({ de, a }) => [de, a])
      .filter((m) => m.parti)
      .map((m) => [m.utilisateurId, m.pseudo]),
  );
  if (partis.size === 0) return null;
  return (
    <Texte variante="phrase" couleur="texteSecondaire">
      {`${[...partis.values()].join(' et ')} ${partis.size > 1 ? 'ont' : 'a'} quitté le groupe`}
    </Texte>
  );
}

function MonRemboursement({
  groupeId,
  remboursement: { de, a, montantCentimes },
  devise,
}: {
  groupeId: string;
  remboursement: Remboursement;
  devise: string;
}) {
  const moiId = useMoi().data?.id;
  const { mutateAsync: rembourser } = useRembourser(groupeId);
  const [confirmation, setConfirmation] = useState(false);
  const somme = formaterMontant(montantCentimes, devise);
  return (
    <Carte couleur="jaune">
      <Texte variante="boutonGrand">
        {de.utilisateurId === moiId
          ? `Tu dois ${somme} à ${a.pseudo}`
          : `${de.pseudo} te doit ${somme}`}
      </Texte>
      <Bouton
        libelle="Marquer comme remboursé"
        taille="petit"
        onPress={() => {
          setConfirmation(true);
        }}
      />
      <Confirmation
        visible={confirmation}
        onFermer={() => {
          setConfirmation(false);
        }}
        question={`Marquer ${somme} comme remboursés ?`}
        consequence="Les soldes de tout le groupe seront mis à jour."
        confirmer="C’est remboursé"
        sansPerte
        action={() => rembourser({ deId: de.utilisateurId, aId: a.utilisateurId, montantCentimes })}
      />
    </Carte>
  );
}
