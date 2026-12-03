import { describe, expect, it } from 'vitest';

import { schemaConnexion, schemaInscription } from './auth';

describe('schémas d’authentification', () => {
  it('normalise l’e-mail (espaces, majuscules)', () => {
    const r = schemaInscription.parse({ email: ' Ana@Exemple.FR ', motDePasse: 'dix-caracteres' });
    expect(r.email).toBe('ana@exemple.fr');
  });

  it('exige 10 caractères et au plus 72 octets pour le mot de passe', () => {
    expect(schemaInscription.safeParse({ email: 'a@b.fr', motDePasse: '123456789' }).success).toBe(
      false,
    );
    expect(
      schemaInscription.safeParse({ email: 'a@b.fr', motDePasse: 'a'.repeat(72) }).success,
    ).toBe(true);
    expect(
      schemaInscription.safeParse({ email: 'a@b.fr', motDePasse: 'é'.repeat(37) }).success,
    ).toBe(false);
  });

  it('refuse les champs inattendus', () => {
    expect(
      schemaConnexion.safeParse({ email: 'a@b.fr', motDePasse: 'x', role: 'ADMIN' }).success,
    ).toBe(false);
  });
});
