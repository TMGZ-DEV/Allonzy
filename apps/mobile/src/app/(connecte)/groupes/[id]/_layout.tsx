import { Tabs } from 'expo-router';

import { useTheme } from '../../../../theme';

// Accueil reste sous les autres onglets, même quand un lien ouvre directement un autre onglet.
export const unstable_settings = { initialRouteName: 'index' };

/**
 * Onglets d'un groupe : Accueil, Dépenses, Messages, Agenda, Plus (Accueil à l'entrée).
 * shortcut: libellés sans icônes, en attendant l'ajout des icônes Lucide.
 */
export default function OngletsGroupe() {
  const theme = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarIcon: () => null,
        tabBarActiveTintColor: theme.couleurs.primaire,
        tabBarInactiveTintColor: theme.couleurs.texteSecondaire,
        tabBarStyle: {
          backgroundColor: theme.couleurs.surface,
          borderTopColor: theme.couleurs.bordure,
        },
        tabBarLabelStyle: theme.typographie.legende,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Accueil' }} />
      <Tabs.Screen name="depenses" options={{ title: 'Dépenses' }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
      <Tabs.Screen name="agenda" options={{ title: 'Agenda' }} />
      <Tabs.Screen name="plus" options={{ title: 'Plus' }} />
    </Tabs>
  );
}
