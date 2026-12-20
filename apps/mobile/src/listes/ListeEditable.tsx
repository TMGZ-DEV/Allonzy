import {
  type AjoutElement,
  type ElementPersonnel,
  LIBELLE_ELEMENT_MAX,
  schemaAjoutElement,
} from '@allonzy/shared';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { ErreurClientApi } from '../api';
import { Bouton, ChampSaisie, ElementListe, Texte } from '../composants';

/** Ce que les écrans de liste lisent d'une mutation (TanStack Query). */
interface Action<V> {
  isPending: boolean;
  mutateAsync: (variables: V) => Promise<unknown>;
}

function messageErreur(err: unknown): string {
  return err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.';
}

/**
 * Éléments d'une liste (commune T06.3 ou personnelle T06.4), déjà dans l'ordre de l'API (cochés en
 * bas). Appui sur la ligne : coche ou décoche (T06.5). « Retirer », sans confirmation : un élément
 * se rajoute en un geste.
 */
export function ElementsEditables<T extends ElementPersonnel>({
  elements,
  retrait,
  coche,
  sousTitre,
}: {
  elements: readonly T[];
  retrait: Action<string>;
  coche: Action<{ elementId: string; fait: boolean }>;
  sousTitre?: (element: T) => string | undefined;
}) {
  const [erreur, setErreur] = useState<string>();

  async function agir(action: () => Promise<unknown>) {
    setErreur(undefined);
    try {
      await action();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  // Une action à la fois (retrait ou coche) : pas de coche d'un élément en cours de retrait.
  const enCours = retrait.isPending || coche.isPending;
  return (
    <>
      {erreur ? (
        <Texte variante="legende" couleur="erreur">
          {erreur}
        </Texte>
      ) : null}
      {elements.map((e) => (
        <ElementListe
          key={e.id}
          titre={e.libelle}
          sousTitre={sousTitre?.(e)}
          coche={e.fait}
          // shortcut: coche en texte, comme le choix des participants d'une dépense, en
          // attendant les icônes Lucide.
          gauche={<Texte variante="corpsFort">{e.fait ? '✓' : '○'}</Texte>}
          onPress={() => {
            if (enCours) return;
            void agir(() => coche.mutateAsync({ elementId: e.id, fait: !e.fait }));
          }}
          droite={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Retirer ${e.libelle}`}
              accessibilityState={{ disabled: enCours }}
              disabled={enCours}
              hitSlop={12}
              onPress={() => {
                void agir(() => retrait.mutateAsync(e.id));
              }}
            >
              <Texte variante="corpsFort" couleur={enCours ? 'texteSecondaire' : 'erreur'}>
                Retirer
              </Texte>
            </Pressable>
          }
        />
      ))}
    </>
  );
}

/** Champ d'ajout d'un élément : libellé obligatoire, vidé une fois l'élément enregistré. */
export function ChampAjoutElement({ ajout }: { ajout: Action<AjoutElement> }) {
  const [libelle, setLibelle] = useState('');
  const [erreur, setErreur] = useState<string>();

  async function ajouter() {
    if (ajout.isPending) return;
    const resultat = schemaAjoutElement.safeParse({ libelle });
    if (!resultat.success) {
      setErreur(resultat.error.issues[0]?.message);
      return;
    }
    setErreur(undefined);
    try {
      await ajout.mutateAsync(resultat.data);
      setLibelle('');
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <>
      <ChampSaisie
        libelle="Nouvel élément"
        value={libelle}
        onChangeText={setLibelle}
        placeholder="Crème solaire, pain, réserver le taxi…"
        erreur={erreur}
        maxLength={LIBELLE_ELEMENT_MAX}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => {
          void ajouter();
        }}
      />
      <Bouton
        libelle="Ajouter"
        chargement={ajout.isPending}
        onPress={() => {
          void ajouter();
        }}
      />
    </>
  );
}
