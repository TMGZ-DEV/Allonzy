import type { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { theme } from '../theme';
import { Icone, type NomIcone } from './Icone';
import { Texte } from './Texte';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const ONGLETS: Record<string, { libelle: string; icone: NomIcone }> = {
  index: { libelle: 'Accueil', icone: 'accueil' },
  depenses: { libelle: 'Dépenses', icone: 'depenses' },
  messages: { libelle: 'Messages', icone: 'messages' },
  agenda: { libelle: 'Agenda', icone: 'agenda' },
  plus: { libelle: 'Plus', icone: 'points' },
};

/** Barre d'onglets du groupe : bandeau noir arrondi, onglet courant en corail. */
export function BarreOnglets({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: theme.espacements.e8,
        paddingHorizontal: theme.espacements.e16,
        paddingBottom: Math.max(theme.espacements.e14, bottom),
        backgroundColor: theme.couleurs.fond,
      }}
    >
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Onglets du groupe"
        style={{
          flexDirection: 'row',
          padding: theme.espacements.e6,
          borderRadius: theme.rayons.feuille,
          backgroundColor: theme.couleurs.encre,
        }}
      >
        {state.routes.map((route, i) => {
          const onglet = ONGLETS[route.name];
          if (!onglet) return null;
          const actif = state.index === i;
          const couleur = actif ? 'encre' : 'blanc';
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={onglet.libelle}
              accessibilityState={{ selected: actif }}
              onPress={() => {
                const { defaultPrevented } = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!actif && !defaultPrevented) navigateToTab(route.key);
              }}
              style={{
                flex: 1,
                minHeight: theme.tailles.boutonGrand,
                borderRadius: theme.rayons.onglet,
                backgroundColor: theme.couleurs[actif ? 'corail' : 'transparent'],
                alignItems: 'center',
                justifyContent: 'center',
                gap: theme.espacements.e2,
              }}
            >
              <Icone nom={onglet.icone} couleur={couleur} />
              <Texte
                variante={actif ? 'mentionForte' : 'mentionMoyenne'}
                couleur={couleur}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                maxFontSizeMultiplier={1}
              >
                {onglet.libelle}
              </Texte>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
