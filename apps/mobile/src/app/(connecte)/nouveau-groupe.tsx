import {
  type CreationGroupe,
  DEVISE_PAR_DEFAUT,
  DEVISES,
  type Devise,
  NOM_GROUPE_MAX,
  PAYS,
  schemaCreationGroupe,
  VILLE_MAX,
} from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../api';
import { Bouton, ChampSaisie, ElementListe, Ecran, Texte } from '../../composants';
import { useCreerGroupe } from '../../donnees';

type Champ = keyof CreationGroupe;
type Erreurs = Partial<Record<Champ | 'general', string>>;

/** Pays proposés au plus pendant la recherche. */
const SUGGESTIONS_MAX = 6;
const MESSAGE_DATE = 'Date au format JJ/MM/AAAA';

/** « 1/4/2027 » ou « 01/04/2027 » → « 2027-04-01 » ; null si la forme n'est pas JJ/MM/AAAA. */
function versJour(saisie: string): string | null {
  const morceaux = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(saisie.trim());
  if (!morceaux) return null;
  const [, jour = '', mois = '', annee = ''] = morceaux;
  return `${annee}-${mois.padStart(2, '0')}-${jour.padStart(2, '0')}`;
}

/** Comparaison sans accents ni majuscules, pour chercher « equateur » dans « Équateur ». */
function simplifier(texte: string): string {
  return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Création d'un groupe : nom, pays (recherche dans la liste ISO), ville facultative, dates
 * saisies en JJ/MM/AAAA et devise (euro par défaut, fixée pour toujours). Le créateur devient
 * administrateur ; le groupe s'ouvre ensuite.
 */
export default function NouveauGroupe() {
  const router = useRouter();
  const { mutateAsync: creerGroupe } = useCreerGroupe();
  const [nom, setNom] = useState('');
  const [recherche, setRecherche] = useState('');
  const [paysCode, setPaysCode] = useState<string | null>(null);
  const [ville, setVille] = useState('');
  const [debut, setDebut] = useState('');
  const [fin, setFin] = useState('');
  const [devise, setDevise] = useState<Devise>(DEVISE_PAR_DEFAUT);
  const [choixDevise, setChoixDevise] = useState(false);
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);

  const suggestions =
    paysCode === null && recherche.trim()
      ? PAYS.filter((pays) => simplifier(pays.nom).includes(simplifier(recherche.trim()))).slice(
          0,
          SUGGESTIONS_MAX,
        )
      : [];

  async function valider() {
    const dateDebut = versJour(debut);
    const dateFin = versJour(fin);
    const resultat = schemaCreationGroupe.safeParse({
      nom,
      paysCode: paysCode ?? '',
      ville,
      dateDebut: dateDebut ?? '',
      dateFin: dateFin ?? '',
      devise,
    });
    if (!resultat.success) {
      const parChamp: Erreurs = {};
      for (const probleme of resultat.error.issues) {
        const champ = probleme.path[0] as Champ;
        // Le message des dates mal formées vient de Zod (en anglais) : on le remplace.
        const date =
          (champ === 'dateDebut' || champ === 'dateFin') && probleme.code === 'invalid_format';
        parChamp[champ] ??= date ? MESSAGE_DATE : probleme.message;
      }
      setErreurs(parChamp);
      return;
    }
    setErreurs({});
    setEnvoi(true);
    try {
      const groupe = await creerGroupe(resultat.data);
      router.replace(`/groupes/${groupe.id}`);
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
        libelle="‹ Mes groupes"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Nouveau groupe</Texte>
      <ChampSaisie
        libelle="Nom du groupe"
        value={nom}
        onChangeText={setNom}
        aide={`3 à ${String(NOM_GROUPE_MAX)} caractères`}
        erreur={erreurs.nom}
        maxLength={NOM_GROUPE_MAX}
      />
      <ChampSaisie
        libelle="Pays"
        value={recherche}
        onChangeText={(texte) => {
          setRecherche(texte);
          setPaysCode(null);
        }}
        aide="Tape le début du nom puis choisis dans la liste"
        erreur={erreurs.paysCode}
        autoCorrect={false}
      />
      {suggestions.map((pays) => (
        <ElementListe
          key={pays.code}
          titre={pays.nom}
          onPress={() => {
            setPaysCode(pays.code);
            setRecherche(pays.nom);
          }}
        />
      ))}
      <ChampSaisie
        libelle="Ville (facultatif)"
        value={ville}
        onChangeText={setVille}
        erreur={erreurs.ville}
        maxLength={VILLE_MAX}
      />
      <ChampSaisie
        libelle="Date de début"
        value={debut}
        onChangeText={setDebut}
        placeholder="JJ/MM/AAAA"
        erreur={erreurs.dateDebut}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      <ChampSaisie
        libelle="Date de fin"
        value={fin}
        onChangeText={setFin}
        placeholder="JJ/MM/AAAA"
        erreur={erreurs.dateFin}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      <ElementListe
        titre={`Devise : ${devise}`}
        sousTitre="Ne pourra plus être changée ensuite"
        onPress={() => {
          setChoixDevise((avant) => !avant);
        }}
      />
      {choixDevise
        ? DEVISES.map((code) => (
            <ElementListe
              key={code}
              titre={code}
              sousTitre={code === devise ? 'Choisie' : undefined}
              onPress={() => {
                setDevise(code);
                setChoixDevise(false);
              }}
            />
          ))
        : null}
      {erreurs.devise ? <Texte couleur="erreur">{erreurs.devise}</Texte> : null}
      {erreurs.general ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreurs.general}
        </Texte>
      ) : null}
      <Bouton
        libelle="Créer le groupe"
        chargement={envoi}
        onPress={() => {
          void valider();
        }}
      />
    </Ecran>
  );
}
