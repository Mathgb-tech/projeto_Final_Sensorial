import type { Feature, Polygon } from 'geojson';
import type { Coordenada } from './locais-dados';

export const RAIOS_PROXIMIDADE = [50, 100, 250, 500] as const;
export type RaioProximidade = typeof RAIOS_PROXIMIDADE[number];
export type OrigemProximidade = Coordenada & { raioMetros: RaioProximidade };
export type PosicaoGps = Coordenada & { precisao: number };
const RAIO_TERRA = 6_371_000;
const RAD = Math.PI / 180;

export function distanciaEmMetros(a: Coordenada, b: Coordenada): number {
  const fator = Math.sin((b.latitude - a.latitude) * RAD / 2) ** 2
    + Math.cos(a.latitude * RAD) * Math.cos(b.latitude * RAD)
    * Math.sin((b.longitude - a.longitude) * RAD / 2) ** 2;
  return 2 * RAIO_TERRA * Math.asin(Math.sqrt(Math.min(1, fator)));
}

export function circuloGeografico(centro: Coordenada, metros: number, tipo: 'precisao' | 'raio'): Feature<Polygon> {
  const lat = centro.latitude * RAD;
  const distancia = metros / RAIO_TERRA;
  const anel = Array.from({ length: 64 }, (_, indice) => {
    const angulo = -indice * Math.PI / 32;
    const destinoLat = Math.asin(Math.sin(lat) * Math.cos(distancia)
      + Math.cos(lat) * Math.sin(distancia) * Math.cos(angulo));
    const deltaLng = Math.atan2(Math.sin(angulo) * Math.sin(distancia) * Math.cos(lat),
      Math.cos(distancia) - Math.sin(lat) * Math.sin(destinoLat));
    return [centro.longitude + deltaLng / RAD, destinoLat / RAD];
  });
  anel.push(anel[0]);
  return { type: 'Feature', properties: { tipo }, geometry: { type: 'Polygon', coordinates: [anel] } };
}
