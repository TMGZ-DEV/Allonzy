import type { Proposition } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../../../api';
import { Bouton, Carte, Ecran, EtatVide, Segments, Texte } from '../../../../composants';
import { horodatageAffiche } from '../../../../dates';
import {
  EtatRequete,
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
 * récente d'abord avec le nom de son auteur, supprimable par lui ou l'administrateur (T05.2), et le
 * calendrier commun, vide jusqu'à T08.1.
 */
export default function OngletAgenda() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [vue, setVue] = useState<Vue>('propositions');
  const propositions = usePropositions(id);
  const rafraichir = useTirerPourRafraichir(propositions.refetch);
  const proposer = () => {
    router.push(`/nouvelle-proposition/${id}`);
  };
  return (
    <Ecran rafraichir={vue === 'propositions' ? rafraichir : undefined}>
      <Texte variante="titreEcran">Agenda</Texte>
      <Segments options={VUES} valeur={vue} onChange={setVue} />
      {vue === 'calendrier' ? (
        <EtatVide titre="Bientôt disponible" message="Le calendrier commun apparaîtra ici." />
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

/**
 * Une proposition : titre, lieu, description, puis qui l'a proposée et quand. Son auteur et
 * l'administrateur peuvent la supprimer, après confirmation.
 */
function CarteProposition({
  groupeId,
  proposition: p,
}: {
  groupeId: string;
  proposition: Proposition;
}) {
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
