import { ActivityIndicator, Pressable, View } from 'react-native';

import { theme } from '../theme';
import { Icone, type NomIcone } from './Icone';
import { Texte } from './Texte';

export interface EntreeMenu {
  libelle: string;
  onPress: () => void;
  icone?: NomIcone;
  chargement?: boolean;
}

/** Menu en lignes sur fond sable (profil, textes légaux) : libellé à gauche, chevron à droite. */
export function Menu({ entrees }: { entrees: readonly EntreeMenu[] }) {
  return (
    <View style={{ backgroundColor: theme.couleurs.sable, borderRadius: theme.rayons.liste }}>
      {entrees.map(({ libelle, onPress, icone = 'suite', chargement = false }, i) => (
        <Pressable
          key={`${String(i)}-${libelle}`}
          accessibilityRole="button"
          accessibilityLabel={libelle}
          accessibilityState={{ busy: chargement }}
          disabled={chargement}
          onPress={onPress}
          style={({ pressed }) => ({
            minHeight: theme.tailles.ligneProfil,
            paddingLeft: theme.espacements.e16,
            paddingRight: theme.espacements.e14,
            borderTopWidth: i > 0 ? theme.tailles.traitFin : 0,
            borderTopColor: theme.couleurs.traitSable,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            opacity: pressed ? theme.opacites.appui : 1,
          })}
        >
          <Texte variante="corpsMoyen" style={{ flexShrink: 1 }}>
            {libelle}
          </Texte>
          {chargement ? (
            <ActivityIndicator color={theme.couleurs.encre} />
          ) : (
            <Icone nom={icone} taille="moyenne" />
          )}
        </Pressable>
      ))}
    </View>
  );
}
