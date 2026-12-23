import {
  centimesDepuisSaisie,
  type CreationDepense,
  type Depense,
  formaterMontant,
  type MembreGroupe,
  partsEgales,
  schemaCreationDepense,
  TITRE_DEPENSE_MAX,
} from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ErreurClientApi } from '../api';
import {
  Avatar,
  Bouton,
  CaseACocher,
  ChampSaisie,
  Choix,
  ElementListe,
  Ecran,
  EnTeteFormulaire,
  Texte,
} from '../composants';
import { aujourdhui, DATE_SAISIE_MAX, jourLong, versJour } from '../dates';
import { EtatRequete, useDepenses, useMembres, useMoi } from '../donnees';
import { moiEnDernier, useAvatars } from '../membres';
import { theme } from '../theme';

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
  const avatar = useAvatars(groupeId);
  const devise = useDepenses(groupeId).data?.devise;
  const [titre, setTitre] = useState(initiale?.titre ?? '');
  const [montant, setMontant] = useState(
    initiale ? saisieDepuisCentimes(initiale.montantCentimes) : '',
  );
  const [date, setDate] = useState(() => jourLong(initiale?.date ?? aujourdhui()));
  const [payeurChoisi, setPayeurChoisi] = useState<string | null>(
    initiale?.payeur.utilisateurId ?? null,
  );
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
    <Ecran ecart="e14">
      <EnTeteFormulaire
        titre={titreEcran}
        retour="Retour aux dépenses"
        onRetour={() => {
          router.back();
        }}
      />
      <EtatRequete requete={membres}>
        {(liste) => {
          // Payeur parti du groupe (modification) : à choisir de nouveau.
          const payeurId = liste.find(
            (m) => m.utilisateurId === (payeurChoisi ?? moi.data?.id),
          )?.utilisateurId;
          const affiches = moiEnDernier(liste, moi.data?.id);
          const parts = partsAffichees(
            liste.map((m) => m.utilisateurId).filter(estCoche),
            centimesDepuisSaisie(montant),
            devise,
          );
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
              <View style={{ flexDirection: 'row', gap: theme.espacements.e10 }}>
                <ChampSaisie
                  libelle={devise ? `Montant (${symbole(devise)})` : 'Montant'}
                  value={montant}
                  onChangeText={setMontant}
                  placeholder="0,00"
                  erreur={erreurs.montantCentimes}
                  keyboardType="decimal-pad"
                  maxLength={13}
                  montant
                  style={{ flex: 1 }}
                />
                <ChampSaisie
                  libelle="Date"
                  value={date}
                  onChangeText={setDate}
                  placeholder="JJ/MM/AAAA"
                  erreur={erreurs.date}
                  keyboardType="numbers-and-punctuation"
                  maxLength={DATE_SAISIE_MAX}
                  style={{ flex: 1 }}
                />
              </View>
              <Choix
                libelle="Payé par"
                options={affiches.map((m) => ({
                  valeur: m.utilisateurId,
                  libelle: avatar(m).nom,
                }))}
                valeur={payeurId}
                onChange={setPayeurChoisi}
                erreur={erreurs.payeurId}
              />
              <View style={{ gap: theme.espacements.e2 }}>
                <Texte variante="detailFort">Pour qui ? (parts égales)</Texte>
                {partis(liste).length > 0 ? (
                  <Texte variante="detail" couleur="texteSecondaire">
                    {`${partis(liste).join(', ')} : parti du groupe, sa part sera répartie entre les participants cochés.`}
                  </Texte>
                ) : null}
                <View>
                  {affiches.map((membre) => {
                    const coche = estCoche(membre.utilisateurId);
                    const qui = avatar(membre);
                    return (
                      <ElementListe
                        key={membre.utilisateurId}
                        titre={qui.nom}
                        trait="bas"
                        gauche={
                          <>
                            <CaseACocher cochee={coche} />
                            <Avatar {...qui} taille="mini" />
                          </>
                        }
                        droite={
                          <Texte variante="courant" couleur="texteAttenue">
                            {coche ? (parts.get(membre.utilisateurId) ?? '') : '—'}
                          </Texte>
                        }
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
                </View>
                {erreurs.participantIds ? (
                  <Texte variante="detail" couleur="erreur">
                    {erreurs.participantIds}
                  </Texte>
                ) : null}
              </View>
              {erreurs.general ? (
                <Texte couleur="erreur" accessibilityRole="alert">
                  {erreurs.general}
                </Texte>
              ) : null}
              <Bouton
                libelle={libelleBouton}
                taille="grand"
                chargement={envoi}
                style={{ marginTop: 'auto' }}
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

/** Symbole d'une devise, ex. « € », tel qu'il s'affiche dans les montants. */
function symbole(devise: string): string {
  return formaterMontant(0, devise).replace(/[\d\s,.]/g, '');
}

/** Part de chaque participant coché, une fois le montant saisi ; vide sinon. */
function partsAffichees(
  participants: string[],
  centimes: number | null,
  devise: string | undefined,
): Map<string, string> {
  if (centimes === null || devise === undefined || participants.length === 0) return new Map();
  const parts = partsEgales(centimes, participants.length);
  return new Map(participants.map((id, i) => [id, formaterMontant(parts[i] ?? 0, devise)]));
}
