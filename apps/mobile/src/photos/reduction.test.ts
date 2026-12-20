// Tests de la réduction des photos avant l'envoi (T07.10), avec expo-image-manipulator simulé.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { reduirePhoto } from './reduction';

interface ImageSimulee {
  width: number;
  saveAsync: (options: unknown) => Promise<{ uri: string }>;
  release: () => void;
}

const mockEnregistrements: { largeur: number; options: unknown }[] = [];
const mockRedimensionnements: number[] = [];
let mockLargeurOrigine = 4032;

function mockImage(largeur: number): ImageSimulee {
  return {
    width: largeur,
    saveAsync: (options: unknown) => {
      mockEnregistrements.push({ largeur, options });
      return Promise.resolve({ uri: `file:///cache/${String(largeur)}.jpg` });
    },
    release: () => undefined,
  };
}

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (source: string | ImageSimulee) => {
      let largeur = typeof source === 'string' ? mockLargeurOrigine : source.width;
      const contexte = {
        resize: ({ width }: { width: number }) => {
          mockRedimensionnements.push(width);
          largeur = width;
          return contexte;
        },
        renderAsync: () => Promise.resolve(mockImage(largeur)),
      };
      return contexte;
    },
  },
}));

beforeEach(() => {
  mockEnregistrements.length = 0;
  mockRedimensionnements.length = 0;
});

describe('reduirePhoto', () => {
  it('réduit une grande photo à 1600 px et crée une miniature de 300 px, en JPEG 75 %', async () => {
    mockLargeurOrigine = 4032;
    expect(await reduirePhoto('file:///photos/plage.heic')).toEqual({
      photo: 'file:///cache/1600.jpg',
      miniature: 'file:///cache/300.jpg',
    });
    expect(mockRedimensionnements).toEqual([1600, 300]);
    expect(mockEnregistrements).toEqual([
      { largeur: 1600, options: { format: 'jpeg', compress: 0.75 } },
      { largeur: 300, options: { format: 'jpeg', compress: 0.75 } },
    ]);
  });

  it('n’agrandit jamais une photo plus petite', async () => {
    mockLargeurOrigine = 1200;
    expect(await reduirePhoto('file:///photos/petite.jpg')).toEqual({
      photo: 'file:///cache/1200.jpg',
      miniature: 'file:///cache/300.jpg',
    });
    // Seule la miniature est redimensionnée ; la photo est seulement ré-encodée.
    expect(mockRedimensionnements).toEqual([300]);

    mockLargeurOrigine = 200;
    expect(await reduirePhoto('file:///photos/icone.png')).toEqual({
      photo: 'file:///cache/200.jpg',
      miniature: 'file:///cache/200.jpg',
    });
  });
});
