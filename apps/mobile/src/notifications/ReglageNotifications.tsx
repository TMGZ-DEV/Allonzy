import { View } from 'react-native';

import { Interrupteur, Texte } from '../composants';
import { messageErreur, useReglageNotifications, useReglerNotifications } from '../donnees';
import { theme } from '../theme';

/**
 * « Notifications du groupe » (T11.0) : réglage du membre connecté, gardé par l'API ; les autres
 * membres et les autres groupes ne changent pas.
 */
export function ReglageNotifications({ groupeId }: { groupeId: string }) {
  const reglage = useReglageNotifications(groupeId);
  const { mutate: regler, isPending, error } = useReglerNotifications(groupeId);
  const coupees = reglage.data?.coupees;
  return (
    <View>
      <View
        style={{
          minHeight: theme.tailles.ligneProfil,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: theme.espacements.e12,
        }}
      >
        <Texte variante="corpsMoyen" style={{ flexShrink: 1 }}>
          Notifications du groupe
        </Texte>
        <Interrupteur
          annonce="Notifications du groupe"
          actif={coupees === false}
          desactive={coupees === undefined || isPending}
          onChange={(actives) => {
            regler(!actives);
          }}
        />
      </View>
      {error ? (
        <Texte variante="detail" couleur="erreur" accessibilityRole="alert">
          {messageErreur(error)}
        </Texte>
      ) : reglage.isError && coupees === undefined ? (
        <Texte variante="detail" couleur="texteSecondaire">
          Indisponible pour le moment
        </Texte>
      ) : null}
    </View>
  );
}
