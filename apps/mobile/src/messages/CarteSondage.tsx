import { type Message, type Sondage, voteDe } from '@allonzy/shared';
import { Pressable, View } from 'react-native';

import { Texte } from '../composants';
import { horodatageAffiche } from '../dates';
import { useTheme } from '../theme';

export interface CarteSondageProps {
  message: Message & { sondage: Sondage };
  moiId: string | undefined;
  /** Choisit une option ; un nouveau choix remplace le précédent. */
  onVoter: (optionId: string) => void;
  /** Un vote part : les options attendent sa réponse. */
  enCours?: boolean;
  /** Vote refusé ou réseau coupé : message affiché sous le sondage. */
  erreur?: string;
  /** Sondage de l'utilisateur : l'appui long propose de le supprimer (T03.3). */
  onAppuiLong?: () => void;
}

const pluriel = (n: number, mot: string) => `${String(n)} ${mot}${n > 1 ? 's' : ''}`;

/**
 * Sondage dans la conversation (T03.4) : la question, puis chaque option avec son nombre de votes
 * et une barre de proportion. L'option choisie est entourée ; toucher une autre option change le
 * vote. Les résultats arrivent en direct (`message:modifie`).
 */
export function CarteSondage({
  message,
  moiId,
  onVoter,
  enCours,
  erreur,
  onAppuiLong,
}: CarteSondageProps) {
  const theme = useTheme();
  const moi = message.auteur.utilisateurId === moiId;
  const { options } = message.sondage;
  const monVote = voteDe(message.sondage, moiId);
  const total = options.reduce((somme, o) => somme + o.votants.length, 0);
  const entete = `${moi ? 'Toi' : message.auteur.pseudo} · ${horodatageAffiche(message.creeLe)}`;
  return (
    <View style={{ alignItems: moi ? 'flex-end' : 'flex-start', gap: theme.espacements.xs }}>
      <Pressable
        accessible
        onLongPress={onAppuiLong}
        accessibilityActions={onAppuiLong ? [{ name: 'longpress', label: 'Supprimer' }] : undefined}
        onAccessibilityAction={onAppuiLong}
      >
        <Texte variante="legende" couleur="texteSecondaire">
          {`Sondage de ${entete}`}
        </Texte>
      </Pressable>
      {/* Pas un élément d'accessibilité : les options restent atteignables une à une. */}
      <Pressable
        accessible={false}
        onLongPress={onAppuiLong}
        style={{
          width: '85%',
          gap: theme.espacements.s,
          padding: theme.espacements.m,
          borderRadius: theme.rayons.moyen,
          borderWidth: theme.tailles.traitFin,
          borderColor: theme.couleurs.bordure,
          backgroundColor: theme.couleurs.surface,
        }}
      >
        <Texte variante="titreCarte">{message.contenu}</Texte>
        <View accessibilityRole="radiogroup" style={{ gap: theme.espacements.s }}>
          {options.map((option) => {
            const choisie = option.id === monVote;
            const votes = option.votants.length;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="radio"
                accessibilityLabel={`${option.libelle}, ${pluriel(votes, 'vote')}`}
                accessibilityState={{ checked: choisie, disabled: enCours }}
                disabled={enCours}
                onPress={() => {
                  if (!choisie) onVoter(option.id);
                }}
                // Chaque option capte le geste : l'appui long y est relayé.
                onLongPress={onAppuiLong}
                style={({ pressed }) => ({
                  minHeight: theme.tailles.zoneTactile,
                  justifyContent: 'center',
                  gap: theme.espacements.xs,
                  paddingHorizontal: theme.espacements.m,
                  paddingVertical: theme.espacements.s,
                  borderRadius: theme.rayons.petit,
                  borderWidth: choisie ? theme.tailles.traitEpais : theme.tailles.traitFin,
                  borderColor: choisie ? theme.couleurs.primaire : theme.couleurs.bordureChamp,
                  opacity: pressed ? theme.opacites.appui : 1,
                })}
              >
                <View style={{ flexDirection: 'row', gap: theme.espacements.s }}>
                  <Texte variante={choisie ? 'corpsFort' : 'corps'} style={{ flex: 1 }}>
                    {option.libelle}
                  </Texte>
                  <Texte variante="montant" couleur="texteSecondaire">
                    {String(votes)}
                  </Texte>
                </View>
                <View
                  style={{
                    height: theme.espacements.xs,
                    borderRadius: theme.rayons.rond,
                    backgroundColor: theme.couleurs.surfaceAlt,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      width: `${String(total === 0 ? 0 : (votes / total) * 100)}%`,
                      height: '100%',
                      backgroundColor: theme.couleurs.primaire,
                    }}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
        <Texte variante="legende" couleur={erreur ? 'erreur' : 'texteSecondaire'}>
          {erreur ??
            `${pluriel(total, 'vote')} · ${monVote ? 'Touche une autre option pour changer' : 'Touche une option pour voter'}`}
        </Texte>
      </Pressable>
    </View>
  );
}
