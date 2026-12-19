import {
  centimesDepuisSaisie,
  type CreationDepense,
  type MembreGroupe,
  schemaCreationDepense,
  TITRE_DEPENSE_MAX,
} from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../../api';
import { Avatar, Bouton, ChampSaisie, ElementListe, Ecran, Texte } from '../../../composants';
import { aujourdhuiAffiche, versJour } from '../../../dates';
import { EtatRequete, useCreerDepense, useDepenses, useMembres, useMoi } from '../../../donnees';

type Champ = keyof CreationDepense;
type Erreurs = Partial<Record<Champ | 'general', string>>;

const MESSAGE_MONTANT = 'Montant supérieur à zéro, 2 décimales au plus (ex. 12,50)';

/**
 * Nouvelle dépense du groupe : titre, montant dans la devise du groupe, payeur (moi par
 * défaut), participants (tous cochés par défaut, parts égales) et date (aujourd'hui par
 * défaut). Revient à l'onglet Dépenses, où elle apparaît.
 */
export default function NouvelleDepense() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const membres = useMembres(id);
  const moi = useMoi();
  const devise = useDepenses(id).data?.devise;
  const { mutateAsync: creerDepense } = useCreerDepense(id);
  const [titre, setTitre] = useState('');
  const [montant, setMontant] = useState('');
  const [date, setDate] = useState(aujourdhuiAffiche);
  const [payeurChoisi, setPayeurChoisi] = useState<string | null>(null);
  const [choixPayeur, setChoixPayeur] = useState(false);
  /** Membres décochés : tous participent tant qu'on n'en retire pas. */
  const [exclus, setExclus] = useState<ReadonlySet<string>>(new Set());
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);

  async function valider(liste: MembreGroupe[], payeurId: string | undefined) {
    const montantCentimes = centimesDepuisSaisie(montant);
    const jour = versJour(date);
    const resultat = schemaCreationDepense.safeParse({
      titre,
      montantCentimes: montantCentimes ?? undefined,
      payeurId: payeurId ?? '',
      participantIds: liste.map((m) => m.utilisateurId).filter((u) => !exclus.has(u)),
      date: jour ?? '',
    });
    const parChamp: Erreurs = {};
    if (montantCentimes === null) parChamp.montantCentimes = MESSAGE_MONTANT;
    for (const probleme of resultat.error?.issues ?? []) {
      const champ = probleme.path[0] as Champ;
      // Messages de format de Zod (en anglais) remplacés par les nôtres.
      if (champ === 'date') {
        parChamp.date ??=
          probleme.code === 'custom' ? probleme.message : 'Date au format JJ/MM/AAAA';
      } else if (champ === 'montantCentimes') parChamp.montantCentimes ??= MESSAGE_MONTANT;
      else if (champ === 'payeurId') parChamp.payeurId ??= 'Choisis qui a payé';
      else parChamp[champ] ??= probleme.message;
    }
    if (!resultat.success || Object.keys(parChamp).length > 0) {
      setErreurs(parChamp);
      return;
    }
    setErreurs({});
    setEnvoi(true);
    try {
      await creerDepense(resultat.data);
      router.back();
    } catch (err) {
      setErreurs({
        general:
          err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      });
      setEnvoi(false);
    }
  }

  return (
    <Ecran>
      <Bouton
        libelle="‹ Dépenses"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Nouvelle dépense</Texte>
      <EtatRequete requete={membres}>
        {(liste) => {
          const payeurId =
            payeurChoisi ?? liste.find((m) => m.utilisateurId === moi.data?.id)?.utilisateurId;
          const payeur = liste.find((m) => m.utilisateurId === payeurId);
          return (
            <>
              <ChampSaisie
                libelle="Titre"
                value={titre}
                onChangeText={setTitre}
                placeholder="Restaurant, essence…"
                erreur={erreurs.titre}
                maxLength={TITRE_DEPENSE_MAX}
              />
              <ChampSaisie
                libelle="Montant"
                value={montant}
                onChangeText={setMontant}
                placeholder="0,00"
                aide={devise ? `En ${devise}, la devise du groupe` : undefined}
                erreur={erreurs.montantCentimes}
                keyboardType="decimal-pad"
                maxLength={13}
              />
              <ChampSaisie
                libelle="Date"
                value={date}
                onChangeText={setDate}
                placeholder="JJ/MM/AAAA"
                erreur={erreurs.date}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
              />
              <ElementListe
                titre={`Payé par : ${payeur?.pseudo ?? 'à choisir'}`}
                sousTitre="Toucher pour changer"
                onPress={() => {
                  setChoixPayeur((avant) => !avant);
                }}
              />
              {choixPayeur
                ? liste.map((membre) => (
                    <ElementListe
                      key={membre.utilisateurId}
                      titre={membre.pseudo}
                      sousTitre={membre.utilisateurId === payeurId ? 'A payé' : undefined}
                      gauche={<Avatar nom={membre.pseudo} />}
                      onPress={() => {
                        setPayeurChoisi(membre.utilisateurId);
                        setChoixPayeur(false);
                      }}
                    />
                  ))
                : null}
              {erreurs.payeurId ? <Texte couleur="erreur">{erreurs.payeurId}</Texte> : null}
              <Texte variante="titreSection">Pour qui ? (parts égales)</Texte>
              {liste.map((membre) => {
                const coche = !exclus.has(membre.utilisateurId);
                return (
                  <ElementListe
                    key={membre.utilisateurId}
                    titre={membre.pseudo}
                    gauche={<Avatar nom={membre.pseudo} />}
                    // shortcut: coche en texte, en attendant les icônes Lucide.
                    droite={<Texte variante="corpsFort">{coche ? '✓' : ''}</Texte>}
                    coche={coche}
                    onPress={() => {
                      setExclus((avant) => {
                        const suivant = new Set(avant);
                        if (coche) suivant.add(membre.utilisateurId);
                        else suivant.delete(membre.utilisateurId);
                        return suivant;
                      });
                    }}
                  />
                );
              })}
              {erreurs.participantIds ? (
                <Texte couleur="erreur">{erreurs.participantIds}</Texte>
              ) : null}
              {erreurs.general ? (
                <Texte couleur="erreur" accessibilityRole="alert">
                  {erreurs.general}
                </Texte>
              ) : null}
              <Bouton
                libelle="Enregistrer la dépense"
                chargement={envoi}
                onPress={() => {
                  void valider(liste, payeurId);
                }}
              />
            </>
          );
        }}
      </EtatRequete>
    </Ecran>
  );
}
