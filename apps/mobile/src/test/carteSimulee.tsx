// Composants MapLibre simulés pour Jest : des vues simples, et une caméra dont on lit les appels.
import { jest } from '@jest/globals';
import { type ReactNode, type Ref, useImperativeHandle } from 'react';
import { View } from 'react-native';

export const camera = { easeTo: jest.fn(), zoomTo: jest.fn() };
/** Centre donné à un lecteur d'écran, en [longitude, latitude]. */
export const centre: [number, number] = [139.05, 35.23];

interface PropsSimulees {
  children?: ReactNode;
  ref?: Ref<unknown>;
  testID?: string;
}

export function Map({ children, ref, ...reste }: PropsSimulees) {
  useImperativeHandle(ref, () => ({ getCenter: () => Promise.resolve(centre) }));
  return <View {...reste}>{children}</View>;
}

export function Camera({ ref, initialViewState }: PropsSimulees & { initialViewState?: unknown }) {
  useImperativeHandle(ref, () => camera);
  const vue = { initialViewState };
  return <View testID="carte-camera" {...vue} />;
}

export function Marker({ children, lngLat }: PropsSimulees & { lngLat?: unknown }) {
  const place = { lngLat };
  return (
    <View testID="carte-marqueur" {...place}>
      {children}
    </View>
  );
}

export function GeoJSONSource({ testID, data }: PropsSimulees & { data?: unknown }) {
  const trace = { data };
  return <View testID={testID} {...trace} />;
}

export const Layer = () => null;
