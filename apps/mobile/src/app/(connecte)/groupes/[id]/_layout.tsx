import { Tabs, useLocalSearchParams } from 'expo-router';

import { BarreOnglets } from '../../../../composants';
import { FournisseurGroupe } from '../../../../groupes/courant';
import { useDemanderNotifications } from '../../../../notifications/demande';
import { useSalonGroupe } from '../../../../temps-reel';

// Accueil reste sous les autres onglets, même quand un lien ouvre directement un autre onglet.
export const unstable_settings = { anchor: 'index' };

/**
 * Onglets d'un groupe : Accueil, Dépenses, Messages, Agenda, Plus (Accueil à l'entrée).
 * Tant qu'un onglet du groupe est ouvert, l'app reçoit ses nouveautés en direct.
 */
export default function OngletsGroupe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useSalonGroupe(id);
  // Ouvrir un groupe est le bon moment pour demander les notifications (T11.0).
  useDemanderNotifications();

  return (
    <FournisseurGroupe value={id}>
      <Tabs
        backBehavior="initialRoute"
        screenOptions={{ headerShown: false }}
        tabBar={(props) => <BarreOnglets {...props} />}
      >
        <Tabs.Screen name="index" options={{ title: 'Accueil' }} />
        <Tabs.Screen name="depenses" options={{ title: 'Dépenses' }} />
        <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
        <Tabs.Screen name="agenda" options={{ title: 'Agenda' }} />
        <Tabs.Screen name="plus" options={{ title: 'Plus' }} />
      </Tabs>
    </FournisseurGroupe>
  );
}
