import {
  centimesDepuisSaisie,
  type CreationDepense,
  type Depense,
  type MembreGroupe,
  schemaCreationDepense,
  TITRE_DEPENSE_MAX,
} from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../api';
import { Avatar, Bouton, ChampSaisie, ElementListe, Ecran, Texte } from '../composants';
import { aujourdhuiAffiche, jourAffiche, versJour } from '../dates';
import { EtatRequete, useDepenses, useMembres, useMoi } from '../donnees';

type Champ = keyof CreationDepense;
type Erreurs = Partial<Record<Champ | 'general', string>>;

const MESSAGE_MONTANT = 'Montant supérieur à zéro, 2 décimales au plus (ex. 12,50)';

/** Centimes en saisie à la française, ex. 1250 → « 12,50 ». */
function saisieDepuisCentimes(centimes: number): string {
  return `${String(Math.floor(centimes / 100))},${String(centimes % 100).padStart(2, '0')}`;
}

export interface FormulaireDepenseProps {
  groupeId: string;
  titreEcran: string;
  libelleBouton: string;
  /** Dépense à modifier ; sans elle, formulaire vide d'une nouvelle dépense. */
  initiale?: Depense;
  /** Envoie la dépense validée à l'API ; une erreur levée s'affiche sous le formulaire. */
  envoyer: (depense: CreationDepense) => Promise<unknown>;
}

/**
 * Formulaire d'une dépense du groupe, pour la créer ou la modifier : titre, montant dans la
 * devise du groupe, payeur (moi par défaut), participants (tous cochés par défaut, parts
 * égales) et date (aujourd'hui par défaut). Revient à l'écran précédent une fois enregistré.
 * En modification, un membre parti du groupe n'est plus proposé : il faut choisir parmi les
 * membres actuels.
 */
export function FormulaireDepense({
  groupeId,
  titreEcran,
  libelleBouton,
  initiale,
  envoyer,
}: FormulaireDepenseProps) {
  const router = useRouter();
  const membres = useMembres(groupeId);
  const moi = useMoi();
  const devise = useDepenses(groupeId).data?.devise;
  const [titre, setTitre] = useState(initiale?.titre ?? '');
  const [montant, setMontant] = useState(
    initiale ? saisieDepuisCentimes(initiale.montantCentimes) : '',
  );
  const [date, setDate] = useState(initiale ? jourAffiche(initiale.date) : aujourdhuiAffiche);
  const [payeurChoisi, setPayeurChoisi] = useState<string | null>(
    initiale?.payeur.utilisateurId ?? null,
  );
  const [choixPayeur, setChoixPayeur] = useState(false);
  /** Participants cochés ; null : tous les membres, tant qu'on n'en décoche aucun. */
  const [choisis, setChoisis] = useState<ReadonlySet<string> | null>(
    initiale ? new Set(initiale.participants.map((p) => p.utilisateurId)) : null,
  );
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);
  const estCoche = (utilisateurId: string) => choisis?.has(utilisateurId) ?? true;
  /** Participants de la dépense modifiée qui ont quitté le groupe : ils n'y resteront pas. */
  const partis = (liste: MembreGroupe[]) =>
    (initiale?.participants ?? [])
      .filter((p) => !liste.some((m) => m.utilisateurId === p.utilisateurId))
      .map((p) => p.pseudo);

  async function valider(liste: MembreGroupe[], payeurId: string | undefined) {
    const montantCentimes = centimesDepuisSaisie(montant);
    const jour = versJour(date);
    const resultat = schemaCreationDepense.safeParse({
      titre,
      montantCentimes: montantCentimes ?? undefined,
      payeurId: payeurId ?? '',
      participantIds: liste.map((m) => m.utilisateurId).filter(estCoche),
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
      await envoyer(resultat.data);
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
      <Texte variante="titreEcran">{titreEcran}</Texte>
      <EtatRequete requete={membres}>
        {(liste) => {
          // Payeur parti du groupe (modification) : à choisir de nouveau.
          const payeur = liste.find((m) => m.utilisateurId === (payeurChoisi ?? moi.data?.id));
          const payeurId = payeur?.utilisateurId;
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
              {partis(liste).length > 0 ? (
                <Texte couleur="texteSecondaire">
                  {`${partis(liste).join(', ')} : parti du groupe, sa part sera répartie entre les participants cochés.`}
                </Texte>
              ) : null}
              {liste.map((membre) => {
                const coche = estCoche(membre.utilisateurId);
                return (
                  <ElementListe
                    key={membre.utilisateurId}
                    titre={membre.pseudo}
                    gauche={<Avatar nom={membre.pseudo} />}
                    // shortcut: coche en texte, en attendant les icônes Lucide.
                    droite={<Texte variante="corpsFort">{coche ? '✓' : ''}</Texte>}
                    coche={coche}
                    onPress={() => {
                      setChoisis((avant) => {
                        const suivant = new Set(avant ?? liste.map((m) => m.utilisateurId));
                        if (coche) suivant.delete(membre.utilisateurId);
                        else suivant.add(membre.utilisateurId);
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
                libelle={libelleBouton}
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
