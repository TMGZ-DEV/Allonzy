import {
  type Creneau,
  type Disponibilite,
  DUREE_MIN_CRENEAU_DEFAUT,
  schemaAjoutDisponibilite,
} from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ErreurClientApi } from '../../../api';
import {
  Avatar,
  Bouton,
  BoutonRond,
  Carte,
  ChampSaisie,
  Confirmation,
  ElementListe,
  Ecran,
  EnTetePage,
  EtatVide,
  Retour,
  Segments,
  Texte,
} from '../../../composants';
import { DATE_SAISIE_MAX, periodeAffichee, versJour } from '../../../dates';
import {
  EtatRequete,
  useAjouterDisponibilite,
  useCreneaux,
  useDisponibilites,
  useGroupe,
  useMoi,
  useRetirerDisponibilite,
  useTirerPourRafraichir,
} from '../../../donnees';
import { useAvatars } from '../../../membres';
import { type NomCouleur, theme } from '../../../theme';

const MESSAGE_DATE = 'Date au format JJ/MM/AAAA';

/** Durées minimales proposées pour un créneau, en jours. */
const DUREES = (['1', '2', '3', '5', '7'] as const).map((valeur) => ({
  valeur,
  libelle: `${valeur} j`,
}));
type Duree = (typeof DUREES)[number]['valeur'];

/**
 * Disponibilités du groupe (T09.1), ouvertes depuis l'onglet Plus : chacun ajoute un jour ou une
 * plage de jours où il peut partir, retire les siennes (T09.2) et voit celles de tous les membres,
 * regroupées par membre. Au-dessus, les meilleurs créneaux pour partir ensemble (T09.3).
 */
export default function EcranDisponibilites() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const groupe = useGroupe(id);
  const disponibilites = useDisponibilites(id);
  const [duree, setDuree] = useState<Duree>(String(DUREE_MIN_CRENEAU_DEFAUT) as Duree);
  const creneaux = useCreneaux(id, Number(duree));
  const rafraichir = useTirerPourRafraichir(() =>
    Promise.all([disponibilites.refetch(), creneaux.refetch()]),
  );
  return (
    <Ecran rafraichir={rafraichir}>
      <Retour
        libelle="Plus"
        onPress={() => {
          router.back();
        }}
      />
      <EnTetePage surtitre={groupe?.nom ?? ''} titre="Disponibilités" />
      <Texte couleur="texteSecondaire">
        Indique les jours où tu peux partir : un seul jour, ou du premier au dernier jour d’une
        période.
      </Texte>
      <FormulaireAjout groupeId={id} />
      <Texte variante="titreSection" accessibilityRole="header">
        Meilleurs créneaux
      </Texte>
      <Texte variante="detailFort">Durée minimale du voyage</Texte>
      <Segments options={DUREES} valeur={duree} onChange={setDuree} />
      <EtatRequete requete={creneaux}>
        {({ creneaux: liste }) =>
          liste.length === 0 ? (
            <EtatVide
              titre="Aucun créneau"
              message="Pas encore de jours consécutifs assez longs où des membres sont disponibles."
            />
          ) : (
            <View style={{ gap: theme.espacements.e10 }}>
              {liste.map((c, rang) => (
                <CarteCreneau key={`${c.debut}-${c.fin}-${String(rang)}`} creneau={c} rang={rang} />
              ))}
            </View>
          )
        }
      </EtatRequete>
      <Texte variante="titreSection" accessibilityRole="header">
        Par membre
      </Texte>
      <EtatRequete requete={disponibilites}>
        {({ disponibilites: liste }) =>
          liste.length === 0 ? (
            <EtatVide
              titre="Aucune disponibilité"
              message="Ajoute les tiennes : le groupe verra quand chacun peut partir."
            />
          ) : (
            <ParMembre groupeId={id} disponibilites={liste} />
          )
        }
      </EtatRequete>
    </Ecran>
  );
}

const pluriel = (n: number, un: string, plusieurs = `${un}s`) =>
  `${String(n)} ${n > 1 ? plusieurs : un}`;

const COULEURS: readonly NomCouleur[] = ['jaune', 'menthe', 'lilas', 'rose'];

/** Un créneau classé : ses dates, sa durée, et qui est disponible ; le premier est nommé. */
function CarteCreneau({ creneau, rang }: { creneau: Creneau; rang: number }) {
  const moiId = useMoi().data?.id;
  const nombre = creneau.membres.length;
  const noms = creneau.membres.map((m) => (m.utilisateurId === moiId ? 'toi' : m.pseudo));
  return (
    <Carte
      couleur={COULEURS[rang % COULEURS.length] ?? 'jaune'}
      style={{ gap: theme.espacements.e6 }}
    >
      {rang === 0 ? <Texte variante="surtitreCarte">Meilleur créneau</Texte> : null}
      <Texte variante="titreActivite">
        {`${periodeAffichee(creneau.debut, creneau.fin)} · ${pluriel(creneau.duree, 'jour')}`}
      </Texte>
      <Texte variante="resume">{`${pluriel(nombre, 'membre disponible', 'membres disponibles')} : ${noms.join(', ')}`}</Texte>
    </Carte>
  );
}

/**
 * Les disponibilités regroupées par membre (les miennes d'abord), chaque période dans l'ordre reçu ;
 * les miennes se retirent, après confirmation.
 */
function ParMembre({
  groupeId,
  disponibilites,
}: {
  groupeId: string;
  disponibilites: Disponibilite[];
}) {
  const moiId = useMoi().data?.id;
  const avatar = useAvatars(groupeId);
  const { mutateAsync: retirer } = useRetirerDisponibilite(groupeId);
  /** Gardée après la fermeture : la feuille ne change pas de texte pendant qu'elle disparaît. */
  const [aRetirer, setARetirer] = useState<Disponibilite | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const premiers = [...new Set(disponibilites.map((d) => d.membre.utilisateurId))];
  const rang = (d: Disponibilite) =>
    d.membre.utilisateurId === moiId ? -1 : premiers.indexOf(d.membre.utilisateurId);
  const ordre = [...disponibilites].sort((a, b) => rang(a) - rang(b));
  const periode = (d: Disponibilite) => periodeAffichee(d.debut, d.fin);
  return (
    <View>
      {ordre.map((d) => {
        const qui = avatar(d.membre);
        return (
          <ElementListe
            key={d.id}
            hauteur="depense"
            titre={periode(d)}
            sousTitre={qui.nom}
            gauche={<Avatar {...qui} />}
            droite={
              qui.moi ? (
                <BoutonRond
                  icone="poubelle"
                  couleur="erreur"
                  annonce={`Retirer ${periode(d)}`}
                  onPress={() => {
                    setARetirer(d);
                    setConfirmation(true);
                  }}
                />
              ) : undefined
            }
          />
        );
      })}
      <Confirmation
        visible={confirmation}
        onFermer={() => {
          setConfirmation(false);
        }}
        question="Retirer cette période ?"
        consequence={`${aRetirer ? `« ${periode(aRetirer)} » ` : 'Elle '}disparaîtra des disponibilités de tout le groupe.`}
        confirmer="Retirer"
        action={() => (aRetirer ? retirer(aRetirer.id) : Promise.resolve())}
      />
    </View>
  );
}

/**
 * Ajout d'une disponibilité : « Du » obligatoire, « Au » facultatif (vide : un seul jour). Une fin
 * avant le début est refusée avant l'envoi ; les champs sont vidés une fois l'ajout enregistré.
 */
function FormulaireAjout({ groupeId }: { groupeId: string }) {
  const ajout = useAjouterDisponibilite(groupeId);
  const [du, setDu] = useState('');
  const [au, setAu] = useState('');
  const [erreurs, setErreurs] = useState<{ debut?: string; fin?: string; general?: string }>({});

  async function ajouter() {
    if (ajout.isPending) return;
    const debut = versJour(du) ?? '';
    const resultat = schemaAjoutDisponibilite.safeParse({
      debut,
      fin: au.trim() === '' ? debut : (versJour(au) ?? ''),
    });
    if (!resultat.success) {
      const parChamp: typeof erreurs = {};
      for (const probleme of resultat.error.issues) {
        const champ = probleme.path[0] === 'fin' ? 'fin' : 'debut';
        // Messages de format de Zod (en anglais) remplacés par le nôtre.
        parChamp[champ] ??= probleme.code === 'custom' ? probleme.message : MESSAGE_DATE;
      }
      // « Au » vide reprend « Du » : son erreur de format n'est à montrer que sur « Du ».
      if (au.trim() === '' && parChamp.debut) delete parChamp.fin;
      setErreurs(parChamp);
      return;
    }
    setErreurs({});
    try {
      await ajout.mutateAsync(resultat.data);
      setDu('');
      setAu('');
    } catch (err) {
      setErreurs({
        general:
          err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      });
    }
  }

  return (
    <>
      <View style={{ flexDirection: 'row', gap: theme.espacements.e10 }}>
        <ChampSaisie
          libelle="Du"
          value={du}
          onChangeText={setDu}
          placeholder="JJ/MM/AAAA"
          erreur={erreurs.debut}
          keyboardType="numbers-and-punctuation"
          maxLength={DATE_SAISIE_MAX}
          style={{ flex: 1 }}
        />
        <ChampSaisie
          libelle="Au (facultatif)"
          value={au}
          onChangeText={setAu}
          placeholder="JJ/MM/AAAA"
          erreur={erreurs.fin}
          keyboardType="numbers-and-punctuation"
          maxLength={DATE_SAISIE_MAX}
          style={{ flex: 1 }}
        />
      </View>
      {erreurs.general ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreurs.general}
        </Texte>
      ) : null}
      <Bouton
        libelle="Ajouter mes disponibilités"
        icone="plus"
        chargement={ajout.isPending}
        onPress={() => {
          void ajouter();
        }}
      />
    </>
  );
}
