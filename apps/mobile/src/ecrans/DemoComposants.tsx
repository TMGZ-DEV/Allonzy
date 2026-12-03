import { useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Bouton,
  Carte,
  ChampSaisie,
  Chargement,
  ElementListe,
  EtatErreur,
  EtatVide,
  Texte,
} from '../composants';
import { useTheme } from '../theme';
import type { NomCouleur, VarianteTexte } from '../theme';

const variantes: VarianteTexte[] = [
  'titreEcran',
  'titreSection',
  'titreCarte',
  'corps',
  'corpsFort',
  'montant',
  'legende',
  'bouton',
];

const nuancier: NomCouleur[] = ['primaire', 'secondaire', 'succes', 'erreur', 'alerte'];

export interface DemoComposantsProps {
  /** Ligne d'en-tête, par exemple le nom et la version de l'application. */
  entete?: string;
}

/** Catalogue des jetons et composants de base, affiché seulement en développement. */
export function DemoComposants({ entete }: DemoComposantsProps) {
  const theme = useTheme();
  const [nom, setNom] = useState('');
  const [appuis, setAppuis] = useState(0);

  return (
    <>
      <Texte variante="titreEcran">Composants</Texte>
      {entete ? <Texte couleur="texteSecondaire">{entete}</Texte> : null}

      <Texte variante="titreSection">Typographie</Texte>
      <Carte>
        {variantes.map((variante) => (
          <Texte key={variante} variante={variante}>
            {variante === 'montant' ? '+ 1 234,50 €' : variante}
          </Texte>
        ))}
      </Carte>

      <Texte variante="titreSection">Couleurs</Texte>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.espacements.s }}>
        {nuancier.map((couleur) => (
          <View
            key={couleur}
            style={{
              backgroundColor: theme.couleurs[couleur],
              borderRadius: theme.rayons.petit,
              padding: theme.espacements.s,
            }}
          >
            <Texte variante="legende" couleur={couleur === 'primaire' ? 'surPrimaire' : 'surEtat'}>
              {couleur}
            </Texte>
          </View>
        ))}
      </View>

      <Texte variante="titreSection">Boutons</Texte>
      <Bouton
        libelle={`Primaire (${String(appuis)})`}
        onPress={() => {
          setAppuis((n) => n + 1);
        }}
      />
      <Bouton libelle="Ajouter une dépense" variante="secondaire" onPress={() => undefined} />
      <Bouton libelle="Contour" variante="contour" onPress={() => undefined} />
      <Bouton libelle="Désactivé" desactive onPress={() => undefined} />
      <Bouton libelle="Envoi" chargement onPress={() => undefined} />

      <Texte variante="titreSection">Champs</Texte>
      <ChampSaisie
        libelle="Nom du groupe"
        aide="Visible par tous les membres"
        value={nom}
        onChangeText={setNom}
        placeholder="Week-end à Lisbonne"
      />
      <ChampSaisie libelle="Montant" erreur="Le montant doit être positif" keyboardType="numeric" />

      <Texte variante="titreSection">Liste</Texte>
      <Carte style={{ padding: 0, overflow: 'hidden' }}>
        <ElementListe
          titre="Camille Martin"
          sousTitre="Administratrice"
          gauche={<Avatar nom="Camille Martin" />}
          droite={
            <Texte variante="montant" couleur="succes">
              + 42,00 €
            </Texte>
          }
          onPress={() => undefined}
        />
        <ElementListe
          titre="Jean-Baptiste"
          sousTitre="Membre"
          gauche={<Avatar nom="Jean-Baptiste" />}
          droite={
            <Texte variante="montant" couleur="erreur">
              − 12,50 €
            </Texte>
          }
        />
      </Carte>

      <Texte variante="titreSection">États</Texte>
      <Carte>
        <EtatVide
          titre="Aucune dépense"
          message="Ajoutez la première dépense du voyage."
          action={{ libelle: 'Ajouter une dépense', onPress: () => undefined }}
        />
      </Carte>
      <Carte>
        <Chargement />
      </Carte>
      <Carte>
        <EtatErreur message="Impossible de charger le groupe." onReessayer={() => undefined} />
      </Carte>
    </>
  );
}
