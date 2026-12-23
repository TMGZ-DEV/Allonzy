import { type Message, type Sondage, voteDe } from '@allonzy/shared';
import { Pressable, View } from 'react-native';

import { Icone, Texte } from '../composants';
import { horodatageAffiche } from '../dates';
import { theme } from '../theme';
import { EnTeteMessage } from './Bulle';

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
 * et une barre de proportion. Toucher une option vote pour elle, ou change son vote ; la sienne est
 * cochée. Le total des votes ferme la carte. Les résultats arrivent en direct (`message:modifie`).
 */
export function CarteSondage({
  message,
  moiId,
  onVoter,
  enCours,
  erreur,
  onAppuiLong,
}: CarteSondageProps) {
  const moi = message.auteur.utilisateurId === moiId;
  const { options } = message.sondage;
  const monVote = voteDe(message.sondage, moiId);
  const total = options.reduce((somme, o) => somme + o.votants.length, 0);
  return (
    <View
      style={{
        alignSelf: moi ? 'flex-end' : 'flex-start',
        width: theme.tailles.sondage,
        maxWidth: '100%',
        gap: theme.espacements.e3,
      }}
    >
      <Pressable
        accessible
        onLongPress={onAppuiLong}
        accessibilityActions={onAppuiLong ? [{ name: 'longpress', label: 'Supprimer' }] : undefined}
        onAccessibilityAction={onAppuiLong}
      >
        <EnTeteMessage
          auteur={moi ? 'Toi' : message.auteur.pseudo}
          suite={`${horodatageAffiche(message.creeLe)} · Sondage`}
        />
      </Pressable>
      {/* Pas un élément d'accessibilité : les options restent atteignables une à une. */}
      <Pressable
        accessible={false}
        onLongPress={onAppuiLong}
        style={{
          gap: theme.espacements.e8,
          paddingVertical: theme.espacements.e12,
          paddingHorizontal: theme.espacements.e14,
          borderRadius: theme.rayons.liste,
          borderBottomLeftRadius: moi ? theme.rayons.liste : theme.rayons.coin,
          borderBottomRightRadius: moi ? theme.rayons.coin : theme.rayons.liste,
          backgroundColor: theme.couleurs.lilas,
        }}
      >
        <Texte variante="corpsFort">{message.contenu}</Texte>
        <View accessibilityRole="radiogroup" style={{ gap: theme.espacements.e8 }}>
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
                hitSlop={theme.espacements.e4}
                onPress={() => {
                  if (!choisie) onVoter(option.id);
                }}
                // Chaque option capte le geste : l'appui long y est relayé.
                onLongPress={onAppuiLong}
                style={({ pressed }) => ({
                  gap: theme.espacements.e4,
                  opacity: pressed ? theme.opacites.appui : 1,
                })}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    gap: theme.espacements.e8,
                  }}
                >
                  <View
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.espacements.e4,
                    }}
                  >
                    {choisie ? <Icone nom="coche" taille="petite" trait={3} /> : null}
                    <Texte variante={choisie ? 'detailFort' : 'detail'} style={{ flexShrink: 1 }}>
                      {choisie ? `${option.libelle} · ton choix` : option.libelle}
                    </Texte>
                  </View>
                  <Texte variante="detail">{pluriel(votes, 'vote')}</Texte>
                </View>
                <View
                  style={{
                    height: theme.tailles.barreSondage,
                    borderRadius: theme.rayons.coin,
                    backgroundColor: theme.couleurs.blanc,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      width: `${String(total === 0 ? 0 : (votes / total) * 100)}%`,
                      height: '100%',
                      borderRadius: theme.rayons.coin,
                      backgroundColor: theme.couleurs.encre,
                    }}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
        <Texte variante="detail">{total === 0 ? 'Aucun vote' : pluriel(total, 'vote')}</Texte>
        {erreur ? (
          <Texte variante="detail" couleur="erreur" accessibilityRole="alert">
            {erreur}
          </Texte>
        ) : null}
      </Pressable>
    </View>
  );
}
