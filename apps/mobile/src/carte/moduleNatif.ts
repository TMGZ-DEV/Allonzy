import { TurboModuleRegistry } from 'react-native';

/** MapLibre est absent d'Expo Go et des versions de l'app installées avant lui (US17). */
export const carteDisponible = () => TurboModuleRegistry.get('MLRNMapViewModule') !== null;
