// Notifications push (T11.0) : jeton de l'appareil et réglage par groupe.
import { z } from 'zod';

/**
 * Jeton Expo Push d'un appareil (`ExponentPushToken[…]`), rendu par expo-notifications.
 * Il ne donne que le droit d'envoyer une notification à ce téléphone.
 */
export const schemaJetonAppareil = z
  .string('Jeton de l’appareil manquant')
  .max(200, 'Jeton de l’appareil trop long')
  .regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,180}\]$/, 'Jeton de l’appareil invalide');

/** Corps de PUT /notifications/appareil : enregistre le jeton du téléphone pour le compte connecté. */
export const schemaEnregistrementAppareil = z.strictObject({ jeton: schemaJetonAppareil });
export type EnregistrementAppareil = z.infer<typeof schemaEnregistrementAppareil>;

/**
 * Corps de POST /auth/deconnexion : le jeton de l'appareil, s'il est donné, est retiré du compte
 * en même temps que la session, même si le jeton d'accès a expiré.
 */
export const schemaDeconnexion = z.strictObject({
  jetonRafraichissement: z.string().min(1).max(200),
  jetonAppareil: schemaJetonAppareil.optional(),
});
export type Deconnexion = z.infer<typeof schemaDeconnexion>;

/** Corps de PUT et réponse de GET /groupes/:groupeId/notifications. */
export const schemaReglageNotifications = z.strictObject({
  coupees: z.boolean('Indique si les notifications du groupe sont coupées'),
});
export type ReglageNotifications = z.infer<typeof schemaReglageNotifications>;
