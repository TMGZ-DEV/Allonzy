// Téléchargement natif des photos (T07.5) : système de fichiers et feuille de partage simulés.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { effacerTelechargements, telechargerEtPartager } from './telechargement';

interface Progression {
  bytesWritten: number;
  totalBytes: number;
}

const mockEtat = {
  dossierExiste: false,
  dossiersEffaces: 0,
  partageDisponible: true,
  partages: [] as [string, unknown][],
  telechargements: [] as { url: string; options: Record<string, unknown> }[],
  issue: (progression: (p: Progression) => void): Promise<{ uri: string; type: string }> => {
    progression({ bytesWritten: 50, totalBytes: 200 });
    return Promise.resolve({ uri: 'file:///cache/telechargements/a.zip', type: 'application/zip' });
  },
};

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  Directory: class {
    get exists() {
      return mockEtat.dossierExiste;
    }
    create() {
      mockEtat.dossierExiste = true;
    }
    delete() {
      mockEtat.dossierExiste = false;
      mockEtat.dossiersEffaces += 1;
    }
  },
  File: {
    downloadFileAsync: (
      url: string,
      _dossier: unknown,
      options: Record<string, unknown> & { onProgress: (p: Progression) => void },
    ) => {
      mockEtat.telechargements.push({ url, options });
      return mockEtat.issue(options.onProgress);
    },
  },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => Promise.resolve(mockEtat.partageDisponible),
  shareAsync: (uri: string, options: unknown) => {
    mockEtat.partages.push([uri, options]);
    return Promise.resolve();
  },
}));

const REQUETE = {
  url: 'https://api.test/telechargement?ids=a',
  entetes: { Authorization: 'Bearer j' },
};

beforeEach(() => {
  mockEtat.dossierExiste = false;
  mockEtat.dossiersEffaces = 0;
  mockEtat.partageDisponible = true;
  mockEtat.partages = [];
  mockEtat.telechargements = [];
});

describe('telechargerEtPartager', () => {
  it('télécharge avec le jeton, suit la progression puis ouvre la feuille de partage', async () => {
    mockEtat.dossierExiste = true; // reste d'un téléchargement précédent
    const fractions: number[] = [];
    await telechargerEtPartager(REQUETE, (f) => fractions.push(f));

    expect(mockEtat.dossiersEffaces).toBe(1);
    expect(mockEtat.telechargements[0]?.url).toBe(REQUETE.url);
    expect(mockEtat.telechargements[0]?.options.headers).toEqual(REQUETE.entetes);
    expect(fractions).toEqual([0.25]);
    expect(mockEtat.partages).toEqual([
      [
        'file:///cache/telechargements/a.zip',
        { mimeType: 'application/zip', dialogTitle: 'Photos Allonzy' },
      ],
    ]);
  });

  it('ignore une progression sans taille connue', async () => {
    mockEtat.issue = (progression) => {
      progression({ bytesWritten: 50, totalBytes: -1 });
      return Promise.resolve({ uri: 'file:///cache/telechargements/a.jpg', type: 'image/jpeg' });
    };
    const fractions: number[] = [];
    await telechargerEtPartager(REQUETE, (f) => fractions.push(f));
    expect(fractions).toEqual([]);
  });

  it('efface le fichier partiel et donne un message clair si le téléchargement échoue', async () => {
    mockEtat.issue = () => Promise.reject(new Error('HTTP 404'));
    await expect(telechargerEtPartager(REQUETE, () => undefined)).rejects.toThrow(
      'Le téléchargement a échoué. Vérifie ta connexion et réessaie.',
    );
    expect(mockEtat.dossierExiste).toBe(false);
    expect(mockEtat.partages).toEqual([]);
  });

  it('refuse sans rien télécharger quand le partage est indisponible', async () => {
    mockEtat.partageDisponible = false;
    await expect(telechargerEtPartager(REQUETE, () => undefined)).rejects.toThrow(
      'Le téléchargement est indisponible sur cet appareil.',
    );
    expect(mockEtat.telechargements).toEqual([]);
  });
});

describe('effacerTelechargements', () => {
  it('efface le dossier des téléchargements s’il existe', () => {
    effacerTelechargements();
    expect(mockEtat.dossiersEffaces).toBe(0);
    mockEtat.dossierExiste = true;
    effacerTelechargements();
    expect(mockEtat.dossiersEffaces).toBe(1);
  });
});
