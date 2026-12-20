import {
  type Creneau,
  type Disponibilite,
  DUREE_MIN_CRENEAU_DEFAUT,
  schemaAjoutDisponibilite,
} from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useState } from 'react';

import { ErreurClientApi } from '../../../api';
import {
  Bouton,
  Carte,
  ChampSaisie,
  Ecran,
  EtatVide,
  Segments,
  SuppressionConfirmee,
  Texte,
} from '../../../composants';
import { periodeAffichee, versJour } from '../../../dates';
import {
  EtatRequete,
  useAjouterDisponibilite,
  useCreneaux,
  useDisponibilites,
  useMoi,
  useRetirerDisponibilite,
  useTirerPourRafraichir,
} from '../../../donnees';
import { useTheme } from '../../../theme';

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
  const disponibilites = useDisponibilites(id);
  const [duree, setDuree] = useState<Duree>(String(DUREE_MIN_CRENEAU_DEFAUT) as Duree);
  const creneaux = useCreneaux(id, Number(duree));
  const rafraichir = useTirerPourRafraichir(() =>
    Promise.all([disponibilites.refetch(), creneaux.refetch()]),
  );
  return (
    <Ecran rafraichir={rafraichir}>
      <Bouton
        libelle="‹ Plus"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Disponibilités</Texte>
      <Texte couleur="texteSecondaire">
        Indique les jours où tu peux partir : un seul jour, ou du premier au dernier jour d’une
        période.
      </Texte>
      <FormulaireAjout groupeId={id} />
      <Texte variante="titreSection">Meilleurs créneaux</Texte>
      <Texte couleur="texteSecondaire">Durée minimale du voyage :</Texte>
      <Segments options={DUREES} valeur={duree} onChange={setDuree} />
      <EtatRequete requete={creneaux}>
        {({ creneaux: liste }) =>
          liste.length === 0 ? (
            <EtatVide
              titre="Aucun créneau"
              message="Pas encore de jours consécutifs assez longs où des membres sont disponibles."
            />
          ) : (
            <>
              {liste.map((c, rang) => (
                <CarteCreneau
                  key={`${c.debut}-${c.fin}-${String(rang)}`}
                  creneau={c}
                  meilleur={rang === 0}
                />
              ))}
            </>
          )
        }
      </EtatRequete>
      <Texte variante="titreSection">Par membre</Texte>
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

/** Un créneau classé : ses dates, sa durée, et qui est disponible ; le premier est mis en évidence. */
function CarteCreneau({ creneau, meilleur }: { creneau: Creneau; meilleur: boolean }) {
  const theme = useTheme();
  const moiId = useMoi().data?.id;
  const nombre = creneau.membres.length;
  const noms = creneau.membres.map((m) => (m.utilisateurId === moiId ? 'toi' : m.pseudo));
  return (
    <Carte
      style={
        meilleur
          ? { borderColor: theme.couleurs.primaire, borderWidth: theme.tailles.traitEpais }
          : undefined
      }
    >
      {meilleur ? (
        <Texte variante="legende" couleur="primaire">
          Meilleur créneau
        </Texte>
      ) : null}
      <Texte variante="titreCarte">
        {`${periodeAffichee(creneau.debut, creneau.fin)} · ${pluriel(creneau.duree, 'jour')}`}
      </Texte>
      <Texte>{`${pluriel(nombre, 'membre disponible', 'membres disponibles')} : ${noms.join(', ')}`}</Texte>
    </Carte>
  );
}

/**
 * Les disponibilités regroupées par membre (les miennes d'abord), chaque période dans l'ordre reçu ;
 * les miennes ont un bouton « Retirer », avec confirmation.
 */
function ParMembre({
  groupeId,
  disponibilites,
}: {
  groupeId: string;
  disponibilites: Disponibilite[];
}) {
  const moiId = useMoi().data?.id;
  const retrait = useRetirerDisponibilite(groupeId);
  const membres = new Map<string, { pseudo: string; periodes: Disponibilite[] }>();
  for (const d of disponibilites) {
    const membre = membres.get(d.membre.utilisateurId);
    if (membre) membre.periodes.push(d);
    else membres.set(d.membre.utilisateurId, { pseudo: d.membre.pseudo, periodes: [d] });
  }
  const ordre = [...membres].sort(([a], [b]) => Number(b === moiId) - Number(a === moiId));
  return (
    <>
      {ordre.map(([utilisateurId, { pseudo, periodes }]) => (
        <Carte key={utilisateurId}>
          <Texte variante="titreCarte">{utilisateurId === moiId ? 'Toi' : pseudo}</Texte>
          {periodes.map((p) => (
            <Fragment key={p.id}>
              <Texte>{periodeAffichee(p.debut, p.fin)}</Texte>
              <SuppressionConfirmee
                autorisee={utilisateurId === moiId}
                libelle="Retirer"
                question={`Retirer « ${periodeAffichee(p.debut, p.fin)} » ?`}
                consequence="Elle disparaîtra des disponibilités de tout le groupe."
                confirmer="Oui, retirer"
                chargement={retrait.isPending && retrait.variables === p.id}
                supprimer={() => retrait.mutateAsync(p.id)}
              />
            </Fragment>
          ))}
        </Carte>
      ))}
    </>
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
      <ChampSaisie
        libelle="Du"
        value={du}
        onChangeText={setDu}
        placeholder="JJ/MM/AAAA"
        erreur={erreurs.debut}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      <ChampSaisie
        libelle="Au (facultatif)"
        value={au}
        onChangeText={setAu}
        placeholder="Vide pour un seul jour"
        erreur={erreurs.fin}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
      />
      {erreurs.general ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreurs.general}
        </Texte>
      ) : null}
      <Bouton
        libelle="Ajouter mes disponibilités"
        chargement={ajout.isPending}
        onPress={() => {
          void ajouter();
        }}
      />
    </>
  );
}
