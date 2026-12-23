import type { Activite, Groupe, Message } from '@allonzy/shared';
import { formaterSolde } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import type { ViewStyle } from 'react-native';

import {
  EtatErreur,
  Bouton,
  DessinAzulejo,
  DessinMer,
  DessinTram,
  Ecran,
  PileAvatars,
  Polaroid,
  Retour,
  Texte,
} from '../../../../composants';
import { aujourdhui, jourCalendrier, periodeAffichee } from '../../../../dates';
import {
  EtatRequete,
  messageErreur,
  useAccueil,
  useActivites,
  useGalerie,
  useMembres,
  useMesGroupes,
  useMessages,
  useMoi,
  useSoldes,
  useTirerPourRafraichir,
} from '../../../../donnees';
import { TRI_GALERIE_PAR_DEFAUT } from '../../../../galerie/tri';
import { destination, motACote, motParDefaut } from '../../../../groupes/affichage';
import { MotDuGroupe } from '../../../../groupes/MotDuGroupe';
import { useAvatars } from '../../../../membres';
import { useGroupeCourant } from '../../../../groupes/courant';
import { theme, type NomCouleur, type VarianteTexte } from '../../../../theme';

/**
 * Accueil du groupe (maquette « 10 ») : le voyage et son mot manuscrit, puis mon solde, les
 * messages non lus, la prochaine activité et la galerie, chacun ouvrant son écran.
 */
export default function AccueilGroupe() {
  const id = useGroupeCourant();
  const router = useRouter();
  const groupes = useMesGroupes();
  const membres = useMembres(id);
  const accueil = useAccueil(id);
  const soldes = useSoldes(id);
  const messages = useMessages(id);
  const activites = useActivites(id);
  const galerie = useGalerie(id, TRI_GALERIE_PAR_DEFAUT);
  const avatar = useAvatars(id);
  const moiId = useMoi().data?.id;

  const relancer = [groupes, membres, accueil, soldes, messages, activites, galerie].map(
    (r) => r.refetch,
  );
  const rafraichir = useTirerPourRafraichir(() => Promise.all(relancer.map((relire) => relire())));

  // Une carte sans données ne se distingue pas d'une carte vide : la panne est dite, une seule fois.
  const enPanne = [membres, accueil, soldes, messages, activites].filter(
    (r) => r.isError && r.data === undefined,
  );

  return (
    <Ecran rafraichir={rafraichir} ecart="e14" onglet>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Retour
          libelle="Mes groupes"
          onPress={() => {
            router.dismissTo('/');
          }}
        />
        {membres.data ? <PileAvatars membres={membres.data.map(avatar)} fond="fond" /> : null}
      </View>
      <EtatRequete requete={groupes}>
        {(liste) => {
          const groupe = liste.find((g) => g.id === id);
          return groupe ? <EnTeteVoyage groupe={groupe} mot={accueil.data?.mot ?? null} /> : null;
        }}
      </EtatRequete>
      {enPanne.length > 0 ? (
        <EtatErreur
          message={messageErreur(enPanne[0]?.error)}
          onReessayer={() => {
            for (const r of enPanne) void r.refetch();
          }}
        />
      ) : null}
      <View style={{ gap: theme.espacements.e10 }}>
        <CarteSolde
          groupeId={id}
          soldeCentimes={
            soldes.data?.soldes.find((s) => s.utilisateurId === moiId)?.soldeCentimes ?? null
          }
          devise={soldes.data?.devise ?? 'EUR'}
        />
        <View style={{ flexDirection: 'row', gap: theme.espacements.e10 }}>
          <CarteMessages
            groupeId={id}
            dernier={messages.data?.messages.at(-1)}
            charge={messages.data !== undefined}
            nonLus={accueil.data?.messagesNonLus ?? 0}
            nomAuteur={(auteur) => avatar(auteur).nom}
          />
          <CarteActivite
            groupeId={id}
            prochaine={prochaineActivite(activites.data?.activites ?? [])}
            charge={activites.data !== undefined}
          />
        </View>
        <CarteGalerie
          groupeId={id}
          photos={accueil.data?.photos}
          nouvelles={accueil.data?.nouvellesPhotos ?? 0}
          miniatures={(galerie.data?.photos ?? []).slice(0, 3).map((p) => p.miniature.url)}
        />
      </View>
    </Ecran>
  );
}

/** Première activité du calendrier (ordre chronologique) qui n'a pas encore commencé. */
function prochaineActivite(
  activites: readonly Activite[],
  maintenant = new Date(),
): Activite | undefined {
  const deux = (n: number) => String(n).padStart(2, '0');
  const instant = `${aujourdhui(maintenant)} ${deux(maintenant.getHours())}:${deux(maintenant.getMinutes())}`;
  return activites.find((a) => `${a.date} ${a.heure}` >= instant);
}

/** Taille du nom : celle de la maquette, réduite pour les noms qui feraient trop de lignes. */
function varianteNom(nom: string): VarianteTexte {
  const longueur = Array.from(nom).length;
  if (longueur <= 24) return 'titreAccueil';
  return longueur <= 36 ? 'titrePage' : 'titreMessages';
}

function EnTeteVoyage({ groupe, mot: choisi }: { groupe: Groupe; mot: string | null }) {
  const [largeur, setLargeur] = useState(0);
  const mot = choisi ?? motParDefaut(groupe, aujourdhui());
  const variante = varianteNom(groupe.nom);
  const aCote = variante === 'titreAccueil' && motACote(groupe.nom, mot, largeur);
  const place: ViewStyle = aCote
    ? { position: 'absolute', top: theme.tailles.motHaut, right: 0 }
    : { alignSelf: 'flex-end' };
  return (
    <View
      style={{ gap: theme.espacements.e6 }}
      onLayout={useCallback((e: { nativeEvent: { layout: { width: number } } }) => {
        setLargeur(e.nativeEvent.layout.width);
      }, [])}
    >
      <Texte variante="etiquette" couleur="texteSecondaire">
        {`${destination(groupe)} · ${periodeAffichee(groupe.dateDebut, groupe.dateFin)}`}
      </Texte>
      <Texte variante={variante} accessibilityRole="header">
        {groupe.nom}
      </Texte>
      <MotDuGroupe groupeId={groupe.id} mot={mot} choisi={choisi} style={place} />
    </View>
  );
}

/** Carte qui ouvre un écran du groupe. */
function CarteLien({
  couleur,
  annonce,
  onPress,
  style,
  children,
}: {
  couleur: NomCouleur;
  annonce: string;
  onPress: () => void;
  style?: ViewStyle;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={annonce}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: theme.couleurs[couleur],
          borderRadius: theme.rayons.carte,
          padding: theme.espacements.e14,
          gap: theme.espacements.e6,
          opacity: pressed ? theme.opacites.appui : 1,
        },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

function CarteSolde({
  groupeId,
  soldeCentimes,
  devise,
}: {
  groupeId: string;
  /** null : pas encore lu. */
  soldeCentimes: number | null;
  devise: string;
}) {
  const router = useRouter();
  const solde = soldeCentimes ?? 0;
  const sens =
    soldeCentimes === null
      ? ''
      : solde > 0
        ? 'On te doit de l’argent'
        : solde < 0
          ? 'Tu dois de l’argent'
          : 'Tes comptes sont à jour';
  const montant = soldeCentimes === null ? '' : formaterSolde(solde, devise);
  return (
    <View
      style={{
        backgroundColor: theme.couleurs.jaune,
        borderRadius: theme.rayons.carte,
        padding: theme.espacements.e14,
        gap: theme.espacements.e10,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Mon solde : ${montant}. ${sens}`}
        onPress={() => {
          router.push(`/groupes/${groupeId}/depenses`);
        }}
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          columnGap: theme.espacements.e8,
        }}
      >
        <View style={{ gap: theme.espacements.e4 }}>
          <Texte variante="titreSection">Mon solde</Texte>
          <Texte variante="detail" couleur="texteSurCouleur">
            {sens}
          </Texte>
        </View>
        <Texte variante="montantSolde">{montant}</Texte>
      </Pressable>
      <Bouton
        libelle="Ajouter une dépense"
        icone="plus"
        onPress={() => {
          router.push(`/nouvelle-depense/${groupeId}`);
        }}
      />
    </View>
  );
}

function resumeMessage(message: Message): string {
  if (message.sondage) return `Sondage : ${message.contenu}`;
  return message.contenu || 'Photo';
}

function CarteMessages({
  groupeId,
  dernier,
  charge,
  nonLus,
  nomAuteur,
}: {
  groupeId: string;
  dernier: Message | undefined;
  charge: boolean;
  nonLus: number;
  nomAuteur: (auteur: Message['auteur']) => string;
}) {
  const router = useRouter();
  const autres = nonLus - 1;
  return (
    <CarteLien
      couleur="lilas"
      annonce={`Messages, ${String(nonLus)} non ${nonLus > 1 ? 'lus' : 'lu'}`}
      onPress={() => {
        router.push(`/groupes/${groupeId}/messages`);
      }}
      style={{ flex: 1 }}
    >
      <View
        style={{
          minHeight: theme.tailles.pastille,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Texte variante="titreSection">Messages</Texte>
        {nonLus > 0 ? (
          <View
            style={{
              minWidth: theme.tailles.pastille,
              height: theme.tailles.pastille,
              paddingHorizontal: theme.espacements.e6,
              borderRadius: theme.rayons.rond,
              backgroundColor: theme.couleurs.encre,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Texte variante="mentionForte" couleur="blanc" maxFontSizeMultiplier={1}>
              {nonLus > 99 ? '99+' : String(nonLus)}
            </Texte>
          </View>
        ) : null}
      </View>
      {dernier ? (
        <View
          style={{
            backgroundColor: theme.couleurs.blanc,
            borderRadius: theme.rayons.bouton,
            borderBottomLeftRadius: theme.rayons.coin,
            paddingVertical: theme.espacements.e8,
            paddingHorizontal: theme.espacements.e10,
          }}
        >
          <Texte variante="mentionForte" numberOfLines={1}>
            {nomAuteur(dernier.auteur)}
          </Texte>
          <Texte variante="detail" numberOfLines={3}>
            {resumeMessage(dernier)}
          </Texte>
        </View>
      ) : charge ? (
        <Texte variante="detail" couleur="texteSurCouleur">
          Aucun message pour l’instant
        </Texte>
      ) : null}
      {autres > 0 ? (
        <Texte variante="detail" couleur="texteSurCouleur">
          {autres > 1 ? `et ${String(autres)} autres messages` : 'et 1 autre message'}
        </Texte>
      ) : null}
    </CarteLien>
  );
}

function CarteActivite({
  groupeId,
  prochaine,
  charge,
}: {
  groupeId: string;
  prochaine: Activite | undefined;
  charge: boolean;
}) {
  const router = useRouter();
  const quand = prochaine ? `${jourCalendrier(prochaine.date)} · ${prochaine.heure}` : '';
  const titre = prochaine?.titre ?? (charge ? 'Rien de prévu' : '');
  return (
    <CarteLien
      couleur="bleu"
      annonce={`Prochaine activité : ${titre}${quand ? `, ${quand}` : ''}`}
      onPress={() => {
        router.push(`/groupes/${groupeId}/agenda?vue=calendrier`);
      }}
      style={{ flex: 1 }}
    >
      <Texte variante="surtitreCarte" couleur="blanc">
        Prochaine activité
      </Texte>
      <Texte variante="titreTuile" couleur="blanc" numberOfLines={3}>
        {titre}
      </Texte>
      <Texte variante="detail" couleur="blanc" style={{ marginTop: 'auto' }}>
        {quand}
      </Texte>
    </CarteLien>
  );
}

const DESSINS = [
  <DessinTram key="tram" />,
  <DessinMer key="mer" soleil="corail" />,
  <DessinAzulejo key="azulejo" />,
];

function CarteGalerie({
  groupeId,
  photos,
  nouvelles,
  miniatures,
}: {
  groupeId: string;
  photos: number | undefined;
  nouvelles: number;
  /** Dernières photos ; les dessins de la maquette complètent jusqu'à trois. */
  miniatures: readonly string[];
}) {
  const router = useRouter();
  const total =
    photos === undefined
      ? ''
      : photos === 0
        ? 'Aucune photo'
        : photos === 1
          ? '1 photo'
          : `${String(photos)} photos`;
  const ajouts =
    nouvelles === 0 ? '' : nouvelles === 1 ? '1 nouvelle' : `${String(nouvelles)} nouvelles`;
  return (
    <CarteLien
      couleur="sable"
      annonce={`Galerie, ${[total, ajouts].filter(Boolean).join(', ')}`}
      onPress={() => {
        router.push(`/galerie/${groupeId}?depuis=accueil`);
      }}
      style={{
        paddingVertical: theme.espacements.e12,
        paddingRight: theme.espacements.e20,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      <View style={{ flexShrink: 1, gap: theme.espacements.e4 }}>
        <Texte variante="titreSection">Galerie</Texte>
        <Texte variante="detail" couleur="texteAttenue">
          {[total, ajouts].filter(Boolean).join('\n')}
        </Texte>
      </View>
      <View style={{ flexDirection: 'row', gap: theme.espacements.e8 }}>
        {theme.rotations.polaroids.map((rotation, i) => {
          const miniature = miniatures[i];
          return (
            <Polaroid key={rotation} rotation={rotation}>
              {miniature ? (
                <Image
                  source={{ uri: miniature }}
                  accessibilityIgnoresInvertColors
                  resizeMode="cover"
                  style={{
                    width: theme.tailles.dessinLargeur,
                    height: theme.tailles.dessinHauteur,
                    backgroundColor: theme.couleurs.pierre,
                  }}
                />
              ) : (
                DESSINS[i]
              )}
            </Polaroid>
          );
        })}
      </View>
    </CarteLien>
  );
}
