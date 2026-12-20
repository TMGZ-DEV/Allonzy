import { Switch } from 'react-native';

import { ErreurClientApi } from '../api';
import { ElementListe, Texte } from '../composants';
import { useReglageNotifications, useReglerNotifications } from '../donnees';
import { useTheme } from '../theme';

/**
 * « Couper les notifications de ce groupe » (T11.0) : réglage du membre connecté, gardé par
 * l'API ; les autres membres et les autres groupes ne changent pas.
 */
export function ReglageNotifications({ groupeId }: { groupeId: string }) {
  const theme = useTheme();
  const reglage = useReglageNotifications(groupeId);
  const { mutate: regler, isPending, error } = useReglerNotifications(groupeId);
  const coupees = reglage.data?.coupees;
  return (
    <>
      <ElementListe
        titre="Notifications de ce groupe"
        sousTitre={
          coupees === undefined
            ? reglage.isError
              ? 'Indisponible pour le moment'
              : 'Chargement…'
            : coupees
              ? 'Coupées'
              : 'Activées sur ce compte'
        }
        droite={
          <Switch
            accessibilityLabel="Recevoir les notifications de ce groupe"
            value={coupees === false}
            disabled={coupees === undefined || isPending}
            onValueChange={(actives) => {
              regler(!actives);
            }}
            trackColor={{ false: theme.couleurs.bordure, true: theme.couleurs.primaire }}
          />
        }
      />
      {error ? (
        <Texte variante="legende" couleur="erreur">
          {error instanceof ErreurClientApi ? error.message : 'Réglage non enregistré. Réessaie.'}
        </Texte>
      ) : null}
    </>
  );
}
