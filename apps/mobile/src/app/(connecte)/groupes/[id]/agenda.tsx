import type { Activite, Proposition } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Bouton,
  BoutonRond,
  Carte,
  Confirmation,
  Ecran,
  EnTetePage,
  EtatVide,
  Icone,
  Segments,
  Texte,
} from '../../../../composants';
import { horodatageAffiche, jourCalendrier } from '../../../../dates';
import {
  EtatRequete,
  useActivites,
  useGroupe,
  useMoi,
  usePropositions,
  useSupprimerActivite,
  useSupprimerProposition,
  useTirerPourRafraichir,
} from '../../../../donnees';
import { useGroupeCourant } from '../../../../groupes/courant';
import { theme, type NomCouleur } from '../../../../theme';

type Vue = 'propositions' | 'calendrier';

const VUES = [
  { valeur: 'propositions', libelle: 'Propositions' },
  { valeur: 'calendrier', libelle: 'Calendrier' },
] as const;

const COULEURS: readonly NomCouleur[] = ['rose', 'menthe', 'lilas', 'jaune'];

/**
 * Onglet Agenda du groupe (maquette « 13 »), en deux vues : les propositions d'activité des membres
 * (T05.1), la plus récente d'abord et ajoutable au calendrier, et le calendrier commun (T08.1),
 * regroupé par jour, dont chaque activité se modifie ou se retire selon les droits (T08.2, T08.3).
 */
export default function OngletAgenda() {
  // La vue est dans l'adresse : la carte ouvre l'onglet directement sur le calendrier.
  const id = useGroupeCourant();
  const { vue = 'propositions' } = useLocalSearchParams<{ vue?: Vue }>();
  const router = useRouter();
  const groupe = useGroupe(id);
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
    <Ecran
      rafraichir={vue === 'propositions' ? rafraichirPropositions : rafraichirCalendrier}
      onglet
    >
      <EnTetePage surtitre={groupe?.nom ?? ''} titre="Agenda" />
      <Segments
        options={VUES}
        valeur={vue}
        onChange={(choisie) => {
          router.setParams({ vue: choisie });
        }}
      />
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
              <View style={{ gap: theme.espacements.e14 }}>
                {parJour(liste).map(([jour, duJour]) => (
                  <JourCalendrier key={jour} groupeId={id} jour={jour} activites={duJour} />
                ))}
                <Bouton libelle="Ajouter une activité" icone="plus" onPress={ajouterActivite} />
              </View>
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
              <View style={{ gap: theme.espacements.e10 }}>
                {liste.map((p, i) => (
                  <CarteProposition
                    key={p.id}
                    groupeId={id}
                    proposition={p}
                    couleur={COULEURS[i % COULEURS.length] ?? 'rose'}
                  />
                ))}
                <Bouton libelle="Proposer une activité" icone="plus" onPress={proposer} />
              </View>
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
function JourCalendrier({
  groupeId,
  jour,
  activites,
}: {
  groupeId: string;
  jour: string;
  activites: Activite[];
}) {
  return (
    <View>
      <View style={{ paddingBottom: theme.espacements.e6 }}>
        <Texte variante="titreSection" couleur="bleu" accessibilityRole="header">
          {jourCalendrier(jour)}
        </Texte>
      </View>
      {activites.map((a) => (
        <LigneActivite key={a.id} groupeId={groupeId} activite={a} />
      ))}
    </View>
  );
}

function LigneActivite({ groupeId, activite: a }: { groupeId: string; activite: Activite }) {
  const router = useRouter();
  const moiId = useMoi().data?.id;
  const { mutateAsync: retirer } = useSupprimerActivite(groupeId);
  const [confirmation, setConfirmation] = useState(false);
  const auteur = a.auteur.utilisateurId === moiId ? 'Toi' : a.auteur.pseudo;
  return (
    <View
      style={{
        minHeight: theme.tailles.ligneActivite,
        borderTopWidth: theme.tailles.traitFin,
        borderTopColor: theme.couleurs.trait,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.espacements.e10,
      }}
    >
      <Texte variante="titreActivite" style={{ width: theme.tailles.heureActivite }}>
        {a.heure}
      </Texte>
      <View style={{ flex: 1, paddingVertical: theme.espacements.e4 }}>
        <Texte variante="corpsFort">{a.titre}</Texte>
        <Texte variante="detail" couleur="texteSecondaire">
          {`${a.lieu ?? 'Lieu à préciser'} · par ${auteur}`}
        </Texte>
        {a.description ? (
          <Texte variante="detail" couleur="texteSecondaire">
            {a.description}
          </Texte>
        ) : null}
      </View>
      {a.peutModifier ? (
        <BoutonRond
          icone="crayon"
          annonce={`Modifier ${a.titre}`}
          onPress={() => {
            router.push(`/modifier-activite/${groupeId}/${a.id}`);
          }}
        />
      ) : null}
      {a.peutSupprimer ? (
        <BoutonRond
          icone="poubelle"
          couleur="erreur"
          annonce={`Retirer ${a.titre}`}
          onPress={() => {
            setConfirmation(true);
          }}
        />
      ) : null}
      <Confirmation
        visible={confirmation}
        onFermer={() => {
          setConfirmation(false);
        }}
        question="Retirer cette activité ?"
        consequence="Elle disparaîtra du calendrier de tout le groupe."
        confirmer="Retirer"
        action={() => retirer(a.id)}
      />
    </View>
  );
}

/**
 * Une proposition : titre, lieu, description, auteur et date ; tout membre peut la mettre au
 * calendrier, son auteur et les admins peuvent la supprimer (T05.2).
 */
function CarteProposition({
  groupeId,
  proposition: p,
  couleur,
}: {
  groupeId: string;
  proposition: Proposition;
  couleur: NomCouleur;
}) {
  const router = useRouter();
  const moiId = useMoi().data?.id;
  const { mutateAsync: supprimer } = useSupprimerProposition(groupeId);
  const [confirmation, setConfirmation] = useState(false);
  const auteur = p.auteur.utilisateurId === moiId ? 'Toi' : p.auteur.pseudo;
  return (
    <Carte couleur={couleur} style={{ gap: theme.espacements.e6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.espacements.e10 }}>
        <Texte variante="titreActivite" accessibilityRole="header" style={{ flex: 1 }}>
          {p.titre}
        </Texte>
        {p.peutSupprimer ? (
          <BoutonRond
            icone="poubelle"
            couleur="erreur"
            fond="blanc"
            annonce={`Supprimer ${p.titre}`}
            onPress={() => {
              setConfirmation(true);
            }}
          />
        ) : null}
      </View>
      {p.lieu ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.e4 }}>
          <Icone nom="epingle" taille="petite" trait={2.5} />
          <Texte variante="detailFort" style={{ flexShrink: 1 }}>
            {p.lieu}
          </Texte>
        </View>
      ) : null}
      {p.description ? <Texte variante="resume">{p.description}</Texte> : null}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: theme.espacements.e4,
          marginTop: theme.espacements.e4,
        }}
      >
        <Texte variante="detail" couleur="texteSurCouleur" style={{ flexShrink: 1 }}>
          {`Proposée par ${auteur} · ${horodatageAffiche(p.creeLe)}`}
        </Texte>
        <Bouton
          libelle="Ajouter au calendrier"
          annonce={`Ajouter au calendrier : ${p.titre}`}
          variante="clair"
          taille="petit"
          onPress={() => {
            router.push({
              pathname: '/nouvelle-activite/[id]',
              params: { id: groupeId, proposition: p.id },
            });
          }}
        />
      </View>
      <Confirmation
        visible={confirmation}
        onFermer={() => {
          setConfirmation(false);
        }}
        question="Supprimer cette proposition ?"
        consequence="Elle disparaîtra pour tout le groupe."
        action={() => supprimer(p.id)}
      />
    </Carte>
  );
}
