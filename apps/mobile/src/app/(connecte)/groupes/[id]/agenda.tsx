import type { Activite, Proposition } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../../../api';
import { Bouton, Carte, Ecran, EtatVide, Segments, Texte } from '../../../../composants';
import { horodatageAffiche, jourCalendrier } from '../../../../dates';
import {
  EtatRequete,
  useActivites,
  useMoi,
  usePropositions,
  useSupprimerProposition,
  useTirerPourRafraichir,
} from '../../../../donnees';

type Vue = 'propositions' | 'calendrier';

const VUES = [
  { valeur: 'propositions', libelle: 'Propositions' },
  { valeur: 'calendrier', libelle: 'Calendrier' },
] as const;

/**
 * Onglet Agenda du groupe, en deux vues : les propositions d'activité des membres (T05.1), la plus
 * récente d'abord avec le nom de son auteur, supprimable par lui ou l'administrateur (T05.2) et
 * ajoutable au calendrier, et le calendrier commun (T08.1), regroupé par jour.
 */
export default function OngletAgenda() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [vue, setVue] = useState<Vue>('propositions');
  const propositions = usePropositions(id);
  const activites = useActivites(id);
  const rafraichirPropositions = useTirerPourRafraichir(propositions.refetch);
  const rafraichirCalendrier = useTirerPourRafraichir(activites.refetch);
  const proposer = () => {
    router.push(`/nouvelle-proposition/${id}`);
  };
  const ajouterActivite = () => {
    router.push(`/nouvelle-activite/${id}`);
  };
  return (
    <Ecran rafraichir={vue === 'propositions' ? rafraichirPropositions : rafraichirCalendrier}>
      <Texte variante="titreEcran">Agenda</Texte>
      <Segments options={VUES} valeur={vue} onChange={setVue} />
      {vue === 'calendrier' ? (
        <EtatRequete requete={activites}>
          {({ activites: liste }) =>
            liste.length === 0 ? (
              <EtatVide
                titre="Calendrier vide"
                message="Ajoute une première activité avec sa date et son heure, ou reprends une proposition."
                action={{ libelle: 'Ajouter une activité', onPress: ajouterActivite }}
              />
            ) : (
              <>
                <Bouton libelle="Ajouter une activité" onPress={ajouterActivite} />
                {parJour(liste).map(([jour, duJour]) => (
                  <JourCalendrier key={jour} jour={jour} activites={duJour} />
                ))}
              </>
            )
          }
        </EtatRequete>
      ) : (
        <EtatRequete requete={propositions}>
          {({ propositions: liste }) =>
            liste.length === 0 ? (
              <EtatVide
                titre="Aucune proposition"
                message="Propose une première activité au groupe : une visite, un restaurant, une randonnée…"
                action={{ libelle: 'Proposer une activité', onPress: proposer }}
              />
            ) : (
              <>
                <Bouton libelle="Proposer une activité" onPress={proposer} />
                {liste.map((p) => (
                  <CarteProposition key={p.id} groupeId={id} proposition={p} />
                ))}
              </>
            )
          }
        </EtatRequete>
      )}
    </Ecran>
  );
}

/** Activités regroupées par jour, dans l'ordre reçu de l'API (chronologique). */
function parJour(activites: Activite[]): [string, Activite[]][] {
  const jours = new Map<string, Activite[]>();
  for (const a of activites) {
    const duJour = jours.get(a.date);
    if (duJour) duJour.push(a);
    else jours.set(a.date, [a]);
  }
  return [...jours];
}

/** Un jour du calendrier : sa date, puis chaque activité avec son heure, son lieu et son auteur. */
function JourCalendrier({ jour, activites }: { jour: string; activites: Activite[] }) {
  const moiId = useMoi().data?.id;
  return (
    <>
      <Texte variante="titreSection">{jourCalendrier(jour)}</Texte>
      {activites.map((a) => (
        <Carte key={a.id}>
          <Texte variante="titreCarte">{`${a.heure} · ${a.titre}`}</Texte>
          {a.lieu ? (
            <Texte variante="legende" couleur="texteSecondaire">
              {a.lieu}
            </Texte>
          ) : null}
          {a.description ? <Texte variante="corps">{a.description}</Texte> : null}
          <Texte variante="legende" couleur="texteSecondaire">
            {`Ajoutée par ${a.auteur.utilisateurId === moiId ? 'toi' : a.auteur.pseudo}`}
          </Texte>
        </Carte>
      ))}
    </>
  );
}

/**
 * Une proposition : titre, lieu, description, puis qui l'a proposée et quand. Tout membre peut
 * l'ajouter au calendrier (T08.1) ; son auteur et l'administrateur peuvent la supprimer, après
 * confirmation.
 */
function CarteProposition({
  groupeId,
  proposition: p,
}: {
  groupeId: string;
  proposition: Proposition;
}) {
  const router = useRouter();
  const moiId = useMoi().data?.id;
  const auteur = p.auteur.utilisateurId === moiId ? 'toi' : p.auteur.pseudo;
  const { mutateAsync: supprimerProposition, isPending: suppression } =
    useSupprimerProposition(groupeId);
  const [confirmation, setConfirmation] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function supprimer() {
    setErreur(null);
    try {
      await supprimerProposition(p.id);
    } catch (err) {
      setConfirmation(false);
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  return (
    <Carte>
      <Texte variante="titreCarte">{p.titre}</Texte>
      {p.lieu ? (
        <Texte variante="legende" couleur="texteSecondaire">
          {p.lieu}
        </Texte>
      ) : null}
      {p.description ? <Texte variante="corps">{p.description}</Texte> : null}
      <Texte variante="legende" couleur="texteSecondaire">
        {`Proposée par ${auteur} · ${horodatageAffiche(p.creeLe)}`}
      </Texte>
      <Bouton
        libelle="Ajouter au calendrier"
        variante="contour"
        onPress={() => {
          router.push({
            pathname: '/nouvelle-activite/[id]',
            params: { id: groupeId, proposition: p.id },
          });
        }}
      />
      {p.peutSupprimer ? (
        confirmation ? (
          <>
            <Texte variante="corpsFort">Supprimer cette proposition ?</Texte>
            <Texte couleur="texteSecondaire">Elle disparaîtra pour tout le groupe.</Texte>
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
          </>
        ) : (
          <Bouton
            libelle="Supprimer"
            variante="contour"
            onPress={() => {
              setConfirmation(true);
            }}
          />
        )
      ) : null}
      {erreur ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
    </Carte>
  );
}
