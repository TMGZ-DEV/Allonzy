// Le simulacre d'expo-constants ne lit que app.json : on y ajoute l'adresse
// de l'API que app.config.ts fournit à l'app (les appels restent simulés).
import { jest } from '@jest/globals';

import type * as NodeCrypto from 'node:crypto';

import type * as ServeurSimule from './src/test/serveurTempsReelSimule';

jest.mock('expo-constants', () => {
  const reel = jest.requireActual<{ default: { expoConfig?: Record<string, unknown> } }>(
    'expo-constants',
  );
  const expoConfig = { ...reel.default.expoConfig, extra: { urlApi: 'http://api.test/api/v1' } };
  return { __esModule: true, default: { ...reel.default, expoConfig } };
});

// Le module natif d'expo-crypto est absent sous Jest (randomUUID renverrait undefined).
jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual<typeof NodeCrypto>('node:crypto').randomUUID(),
}));

// Modules natifs de fichiers et de partage absents sous Jest : inertes par défaut ; les tests de
// l'export (src/profil/donneesPersonnelles.test.tsx) les remplacent pour lire le fichier écrit.
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  Directory: class {
    readonly exists = false;
    create() {
      return undefined;
    }
    delete() {
      return undefined;
    }
  },
  File: class {
    readonly uri: string;
    constructor(dossier: string, nom: string) {
      this.uri = `${dossier}/${nom}`;
    }
    create() {
      return undefined;
    }
    write() {
      return Promise.resolve();
    }
  },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => Promise.resolve(true),
  shareAsync: () => Promise.resolve(),
}));

// Socket.IO jamais branché sur le réseau : les tests du temps réel injectent leur serveur simulé.
jest.mock('socket.io-client', () => {
  const { fabriqueInerte } = jest.requireActual<typeof ServeurSimule>(
    './src/test/serveurTempsReelSimule',
  );
  return { io: fabriqueInerte() };
});
