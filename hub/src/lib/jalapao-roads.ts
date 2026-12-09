import { normalizePlaceSlug } from './normative-capacity';
import type { Place, RoadSurface } from './types';

/**
 * Matriz viária real do Jalapão (estradas de areia 4x4, terra batida e TO-110/TO-255).
 *
 * Espelho 1:1 de `data/routes/jalapao_road_segments_v1.json`.
 * Usada pela trava ecológica anti-concentração (`ecological-redirect.ts` — AUD-4)
 * para evitar redirecionamentos inviáveis em estradas de areia 4x4.
 */
export const ROAD_MATRIX_VERSION = '2026.12.09';

export const JALAPAO_ROAD_TORTUOSITY = 1.4;
export const JALAPAO_4X4_SPEED_KMH = 30;
export const MIN_BOARDING_BUFFER_MIN = 5;

export interface RoadSegment {
  from_slug: string;
  to_slug: string;
  road_distance_km: number;
  travel_time_min: number;
  surface: RoadSurface;
  corridor: string;
  notes: string;
}

export type RoadRouteSource = 'curated_matrix' | 'estimated_4x4_coords';

export interface RoadTravelEstimate {
  roadDistanceKm: number;
  travelTimeMin: number;
  surface: RoadSurface;
  routeSource: RoadRouteSource;
  corridor: string | null;
}

export const JALAPAO_PLACE_ALIASES: Record<string, string[]> = {
  'fervedouro-da-ceica': ['fervedouro-da-ceica', 'fervedouro-ceica', 'fervedouro-do-ceica'],
  'fervedouro-buritis': ['fervedouro-buritis', 'fervedouro-do-buritis', 'fervedouro-dos-buritis'],
  'fervedouro-beija-flor': ['fervedouro-beija-flor', 'fervedouro-do-beija-flor'],
  'fervedouro-macaubas': ['fervedouro-macaubas', 'fervedouro-das-macaubas', 'fervedouro-macauba'],
  'fervedouro-encontro-das-aguas': ['fervedouro-encontro-das-aguas', 'encontro-das-aguas'],
  'fervedouro-rio-sono': ['fervedouro-rio-sono', 'fervedouro-do-rio-sono'],
  'fervedouro-do-encanto': ['fervedouro-do-encanto', 'fervedouro-encanto'],
  'fervedouro-bela-vista': ['fervedouro-bela-vista', 'fervedouro-da-bela-vista'],
  'fervedouro-do-alecrim': ['fervedouro-do-alecrim', 'fervedouro-alecrim'],
  'fervedouro-por-enquanto': ['fervedouro-por-enquanto'],
  'cachoeira-da-formiga': ['cachoeira-da-formiga', 'cachoeira-do-formiga'],
  'cachoeira-da-velha': ['cachoeira-da-velha'],
  'prainha-do-rio-novo': ['prainha-do-rio-novo', 'prainha-rio-novo'],
  'dunas-do-jalapao': ['dunas-do-jalapao', 'dunas'],
  'serra-do-espirito-santo': ['serra-do-espirito-santo', 'morro-do-espirito-santo'],
  'canion-sussuapara': ['canion-sussuapara', 'canion-do-sussuapara', 'sussuapara', 'canion-sucuapara'],
  'pedra-furada': ['pedra-furada', 'pedra-furada-ponte-alta'],
  'lagoa-do-japones': ['lagoa-do-japones', 'lagoa-do-japones-pindorama'],
  'serra-da-catedral': ['serra-da-catedral'],
  'ponte-rio-sono': ['ponte-rio-sono'],
  'poco-encantado': ['poco-encantado'],
  'roncadeira': ['roncadeira', 'cachoeira-roncadeira'],
  'cachoeira-do-evilson': ['cachoeira-do-evilson'],
};

export const JALAPAO_ROAD_SEGMENTS: RoadSegment[] = [
  {
    from_slug: 'fervedouro-da-ceica',
    to_slug: 'fervedouro-buritis',
    road_distance_km: 6.5,
    travel_time_min: 15,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho vicinal de areia 4x4 no corredor norte de Mateiros (TO-110).',
  },
  {
    from_slug: 'fervedouro-da-ceica',
    to_slug: 'fervedouro-beija-flor',
    road_distance_km: 12.0,
    travel_time_min: 26,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Corredor de fervedouros de Mateiros via TO-110 + ramal de areia 4x4.',
  },
  {
    from_slug: 'fervedouro-da-ceica',
    to_slug: 'fervedouro-macaubas',
    road_distance_km: 14.0,
    travel_time_min: 30,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Acesso via TO-110 e estrada de areia fofa 4x4 sentido Mateiros/Formiga.',
  },
  {
    from_slug: 'fervedouro-da-ceica',
    to_slug: 'fervedouro-encontro-das-aguas',
    road_distance_km: 16.0,
    travel_time_min: 34,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho 4x4 em areia no eixo TO-110.',
  },
  {
    from_slug: 'fervedouro-da-ceica',
    to_slug: 'fervedouro-rio-sono',
    road_distance_km: 15.0,
    travel_time_min: 32,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho 4x4 de areia e terra batida na regiao do Rio Formiga/Rio Sono.',
  },
  {
    from_slug: 'fervedouro-buritis',
    to_slug: 'fervedouro-beija-flor',
    road_distance_km: 11.0,
    travel_time_min: 24,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Corredor de fervedouros de Mateiros (TO-110 + acesso 4x4).',
  },
  {
    from_slug: 'fervedouro-buritis',
    to_slug: 'fervedouro-macaubas',
    road_distance_km: 9.5,
    travel_time_min: 22,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho 4x4 entre Buritis e Macaubas (eixo Formiga).',
  },
  {
    from_slug: 'fervedouro-buritis',
    to_slug: 'fervedouro-encontro-das-aguas',
    road_distance_km: 12.5,
    travel_time_min: 28,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho 4x4 no corredor Mateiros Norte.',
  },
  {
    from_slug: 'fervedouro-buritis',
    to_slug: 'fervedouro-rio-sono',
    road_distance_km: 11.5,
    travel_time_min: 25,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho 4x4 no corredor Mateiros Norte.',
  },
  {
    from_slug: 'fervedouro-beija-flor',
    to_slug: 'fervedouro-macaubas',
    road_distance_km: 13.5,
    travel_time_min: 29,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho 4x4 no corredor de fervedouros de Mateiros.',
  },
  {
    from_slug: 'fervedouro-macaubas',
    to_slug: 'fervedouro-encontro-das-aguas',
    road_distance_km: 8.0,
    travel_time_min: 18,
    surface: 'areia_4x4',
    corridor: 'mateiros_norte_to110',
    notes: 'Trecho 4x4 curto proximo a Cachoeira da Formiga.',
  },
  {
    from_slug: 'fervedouro-bela-vista',
    to_slug: 'fervedouro-do-alecrim',
    road_distance_km: 9.0,
    travel_time_min: 20,
    surface: 'terra_batida',
    corridor: 'sao_felix_to110',
    notes: 'Corredor de Sao Felix do Tocantins (TO-110 / acesso terra batida e areia).',
  },
  {
    from_slug: 'fervedouro-bela-vista',
    to_slug: 'fervedouro-por-enquanto',
    road_distance_km: 14.0,
    travel_time_min: 30,
    surface: 'areia_4x4',
    corridor: 'sao_felix_to110',
    notes: 'Corredor de Sao Felix do Tocantins.',
  },
  {
    from_slug: 'fervedouro-bela-vista',
    to_slug: 'fervedouro-do-encanto',
    road_distance_km: 28.0,
    travel_time_min: 55,
    surface: 'areia_4x4',
    corridor: 'sao_felix_to110',
    notes: 'Trecho longo de areia 4x4 entre Sao Felix e o Fervedouro do Encanto.',
  },
  {
    from_slug: 'fervedouro-do-alecrim',
    to_slug: 'fervedouro-por-enquanto',
    road_distance_km: 10.5,
    travel_time_min: 24,
    surface: 'areia_4x4',
    corridor: 'sao_felix_to110',
    notes: 'Corredor de Sao Felix do Tocantins.',
  },
  {
    from_slug: 'fervedouro-da-ceica',
    to_slug: 'fervedouro-do-encanto',
    road_distance_km: 78.0,
    travel_time_min: 145,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_sao_felix',
    notes:
      'Deslocamento intermunicipal longo Mateiros <-> Sao Felix (TO-110 areia 4x4); inviavel para redirecionamento imediato.',
  },
  {
    from_slug: 'fervedouro-da-ceica',
    to_slug: 'fervedouro-bela-vista',
    road_distance_km: 72.0,
    travel_time_min: 135,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_sao_felix',
    notes: 'Deslocamento intermunicipal Mateiros <-> Sao Felix (TO-110 areia 4x4).',
  },
  {
    from_slug: 'fervedouro-buritis',
    to_slug: 'fervedouro-do-encanto',
    road_distance_km: 74.0,
    travel_time_min: 140,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_sao_felix',
    notes: 'Deslocamento intermunicipal Mateiros <-> Sao Felix (TO-110 areia 4x4).',
  },
  {
    from_slug: 'fervedouro-buritis',
    to_slug: 'fervedouro-bela-vista',
    road_distance_km: 68.0,
    travel_time_min: 130,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_sao_felix',
    notes: 'Deslocamento intermunicipal Mateiros <-> Sao Felix (TO-110 areia 4x4).',
  },
  {
    from_slug: 'fervedouro-beija-flor',
    to_slug: 'fervedouro-do-encanto',
    road_distance_km: 82.0,
    travel_time_min: 155,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_sao_felix',
    notes: 'Deslocamento intermunicipal Mateiros <-> Sao Felix (TO-110 areia 4x4).',
  },
  {
    from_slug: 'fervedouro-macaubas',
    to_slug: 'fervedouro-bela-vista',
    road_distance_km: 64.0,
    travel_time_min: 120,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_sao_felix',
    notes: 'Deslocamento intermunicipal Mateiros <-> Sao Felix (TO-110 areia 4x4).',
  },
  {
    from_slug: 'fervedouro-macaubas',
    to_slug: 'fervedouro-do-encanto',
    road_distance_km: 70.0,
    travel_time_min: 130,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_sao_felix',
    notes: 'Deslocamento intermunicipal Mateiros <-> Sao Felix (TO-110 areia 4x4).',
  },
  {
    from_slug: 'cachoeira-da-formiga',
    to_slug: 'cachoeira-da-velha',
    road_distance_km: 118.0,
    travel_time_min: 210,
    surface: 'areia_4x4',
    corridor: 'intermunicipal_mateiros_apa_oeste',
    notes: 'Extremos opostos do circuito (Mateiros <-> APA Rio Novo); inviavel para redirecionamento.',
  },
  {
    from_slug: 'cachoeira-da-velha',
    to_slug: 'prainha-do-rio-novo',
    road_distance_km: 14.0,
    travel_time_min: 30,
    surface: 'areia_4x4',
    corridor: 'apa_rio_novo',
    notes: 'Trecho 4x4 na APA Jalapao entre Cachoeira da Velha e Prainha do Rio Novo.',
  },
  {
    from_slug: 'dunas-do-jalapao',
    to_slug: 'serra-do-espirito-santo',
    road_distance_km: 18.0,
    travel_time_min: 40,
    surface: 'areia_4x4',
    corridor: 'pej_dunas',
    notes: 'Corredor interno do Parque Estadual do Jalapao (areia fofa 4x4, TO-255).',
  },
  {
    from_slug: 'canion-sussuapara',
    to_slug: 'ponte-alta',
    road_distance_km: 16.0,
    travel_time_min: 35,
    surface: 'terra_batida',
    corridor: 'ponte_alta',
    notes: 'Acesso urbano de Ponte Alta ao Canion Sussuapara (estimativa curada, seed PROX-01).',
  },
  {
    from_slug: 'canion-sussuapara',
    to_slug: 'pedra-furada',
    road_distance_km: 30.0,
    travel_time_min: 50,
    surface: 'terra_batida',
    corridor: 'ponte_alta',
    notes: 'Trecho de terra batida entre os dois cartoes-postais de Ponte Alta (seed PROX-01).',
  },
  {
    from_slug: 'pedra-furada',
    to_slug: 'lagoa-do-japones',
    road_distance_km: 82.0,
    travel_time_min: 120,
    surface: 'asfalto_misto',
    corridor: 'ponte_alta',
    notes: 'Retorno por Pindorama (asfalto TO + terra); longo, so combina em dia dedicado (seed PROX-01).',
  },
  {
    from_slug: 'sao-felix',
    to_slug: 'serra-da-catedral',
    road_distance_km: 29.6,
    travel_time_min: 55,
    surface: 'terra_batida',
    corridor: 'novo_acordo_retorno',
    notes: 'Saida de Sao Felix sentido Novo Acordo (trilha Wikiloc, seed PROX-01).',
  },
  {
    from_slug: 'serra-da-catedral',
    to_slug: 'ponte-rio-sono',
    road_distance_km: 21.0,
    travel_time_min: 40,
    surface: 'terra_batida',
    corridor: 'novo_acordo_retorno',
    notes: 'Continuacao do corredor de retorno do Rio Sono.',
  },
  {
    from_slug: 'ponte-rio-sono',
    to_slug: 'poco-encantado',
    road_distance_km: 23.0,
    travel_time_min: 45,
    surface: 'terra_batida',
    corridor: 'novo_acordo_retorno',
    notes: 'Trecho final do retorno ate o Poco Encantado.',
  },
  {
    from_slug: 'sao-felix',
    to_slug: 'poco-encantado',
    road_distance_km: 73.4,
    travel_time_min: 130,
    surface: 'terra_batida',
    corridor: 'novo_acordo_retorno',
    notes: 'Trilha Wikiloc completa Sao Felix-Poco Encantado (seed PROX-01 §8).',
  },
  {
    from_slug: 'palmas',
    to_slug: 'roncadeira',
    road_distance_km: 38.0,
    travel_time_min: 35,
    surface: 'asfalto_misto',
    corridor: 'taquarucu_pre',
    notes: 'TO-030 asfaltada Palmas-Taquarucu.',
  },
  {
    from_slug: 'roncadeira',
    to_slug: 'cachoeira-do-evilson',
    road_distance_km: 11.0,
    travel_time_min: 25,
    surface: 'terra_batida',
    corridor: 'taquarucu_pre',
    notes: 'Ramal de terra na Serra de Taquarucu.',
  },
  {
    from_slug: 'sao-felix',
    to_slug: 'cachoeira-da-velha',
    road_distance_km: 120.0,
    travel_time_min: 200,
    surface: 'terra_batida',
    corridor: 'apa_rio_novo',
    notes: 'Alternativa norte via Lizarda ao corredor Mateiros (seed PROX-01 §2.6); longa, nao combina no mesmo dia.',
  },
];

const ALIAS_TO_CANONICAL = new Map<string, string>();
for (const [canonical, aliases] of Object.entries(JALAPAO_PLACE_ALIASES)) {
  ALIAS_TO_CANONICAL.set(normalizePlaceSlug(canonical), canonical);
  for (const alias of aliases) {
    ALIAS_TO_CANONICAL.set(normalizePlaceSlug(alias), canonical);
  }
}

export function resolveCanonicalRoadSlug(placeName: string): string {
  const normalized = normalizePlaceSlug(placeName);
  return ALIAS_TO_CANONICAL.get(normalized) ?? normalized;
}

/**
 * Valida se as coordenadas caem dentro da faixa geográfica adotada no schema
 * PocketBase (`docs/POCKETBASE_SCHEMA.md`: -30 <= lat <= 10, -60 <= lon <= -40).
 */
export function isValidJalapaoCoordinate(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (lat === 0 && lon === 0) return false;
  return lat >= -30 && lat <= 10 && lon >= -60 && lon <= -40;
}

/** Distância geodésica em linha reta (Haversine, em km). */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Resolve distância e tempo real de deslocamento em estrada 4x4 entre dois atrativos.
 *
 * Precedência:
 * 1. Matriz viária real versionada (`JALAPAO_ROAD_SEGMENTS` ou `customSegments`) — simétrica.
 * 2. Estimativa 4x4 sobre coordenadas válidas do Jalapão (Haversine × fator de sinuosidade 1.40
 *    em areia fofa, velocidade média 30 km/h + 5 min de embarque/acesso).
 * 3. `null` quando não há segmento catalogado nem coordenadas válidas (nunca inventa distância).
 */
export function resolveRoadTravel(
  origin: Pick<Place, 'name' | 'latitude' | 'longitude'>,
  candidate: Pick<Place, 'name' | 'latitude' | 'longitude'>,
  customSegments: RoadSegment[] = JALAPAO_ROAD_SEGMENTS,
): RoadTravelEstimate | null {
  const fromSlug = resolveCanonicalRoadSlug(origin.name);
  const toSlug = resolveCanonicalRoadSlug(candidate.name);

  if (fromSlug && toSlug) {
    const seg = customSegments.find((s) => {
      const a = resolveCanonicalRoadSlug(s.from_slug);
      const b = resolveCanonicalRoadSlug(s.to_slug);
      return (a === fromSlug && b === toSlug) || (a === toSlug && b === fromSlug);
    });
    if (seg) {
      return {
        roadDistanceKm: seg.road_distance_km,
        travelTimeMin: seg.travel_time_min,
        surface: seg.surface,
        routeSource: 'curated_matrix',
        corridor: seg.corridor,
      };
    }
  }

  if (
    !isValidJalapaoCoordinate(origin.latitude, origin.longitude) ||
    !isValidJalapaoCoordinate(candidate.latitude, candidate.longitude)
  ) {
    return null;
  }

  const straightKm = haversineKm(
    origin.latitude,
    origin.longitude,
    candidate.latitude,
    candidate.longitude,
  );
  const roadDistanceKm = Math.round(straightKm * JALAPAO_ROAD_TORTUOSITY * 10) / 10;
  const travelTimeMin =
    straightKm < 0.2
      ? MIN_BOARDING_BUFFER_MIN
      : Math.max(
          MIN_BOARDING_BUFFER_MIN,
          Math.round((roadDistanceKm / JALAPAO_4X4_SPEED_KMH) * 60 + MIN_BOARDING_BUFFER_MIN),
        );

  return {
    roadDistanceKm,
    travelTimeMin,
    surface: 'areia_4x4',
    routeSource: 'estimated_4x4_coords',
    corridor: null,
  };
}

export function roadSurfaceShortLabel(surface: RoadSurface): string {
  switch (surface) {
    case 'areia_4x4':
      return '4x4';
    case 'terra_batida':
      return 'terra';
    case 'asfalto_misto':
      return 'misto';
  }
}
