import { Pressable, View } from 'react-native';

import { theme } from '../theme';

export interface InterrupteurProps {
  annonce: string;
  actif: boolean;
  desactive?: boolean;
  onChange: (actif: boolean) => void;
}

/** Interrupteur de la maquette : piste noire quand il est actif, bouton blanc. */
export function Interrupteur({ annonce, actif, desactive = false, onChange }: InterrupteurProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={annonce}
      accessibilityState={{ checked: actif, disabled: desactive }}
      disabled={desactive}
      onPress={() => {
        onChange(!actif);
      }}
      style={{
        minHeight: theme.tailles.zoneTactile,
        paddingHorizontal: theme.espacements.e3,
        justifyContent: 'center',
        opacity: desactive ? theme.opacites.desactive : 1,
      }}
    >
      <View
        style={{
          width: theme.tailles.interrupteurLargeur,
          height: theme.tailles.interrupteurHauteur,
          borderRadius: theme.rayons.bouton,
          padding: theme.espacements.e3,
          backgroundColor: theme.couleurs[actif ? 'encre' : 'route'],
          alignItems: actif ? 'flex-end' : 'flex-start',
        }}
      >
        <View
          style={{
            width: theme.tailles.interrupteurBouton,
            height: theme.tailles.interrupteurBouton,
            borderRadius: theme.rayons.rond,
            backgroundColor: theme.couleurs.blanc,
          }}
        />
      </View>
    </Pressable>
  );
}
