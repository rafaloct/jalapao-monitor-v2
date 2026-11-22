import pb from './pb';
import type {
  CapacityShift,
  CapacityStatus,
  EffectiveCapacity,
  NormativeCapacity,
  Place,
} from './types';

/**
 * Tabela versionada única de limites operacionais/normativos por atrativo.
 *
 * Espelho 1:1 de `data/capacity/normative_capacities_v1.json`,
 * `ops/pocketbase/pb_migrations/1795200000_aud2_place_types_and_capacity_limits.js`
 * e `lib/models/normative_capacity.dart`.
 *
 * Base normativa verificada: `docs/research/NORMAS-VERIFICADAS-JALAPAO.md`.
 * Invariante: limite operacional/normativo NÃO equivale a capacidade de suporte ambiental.
 */
export const NORMATIVE_TABLE_VERSION = '2026.11.22';

export function normalizePlaceSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const DEFAULT_NORMATIVE_CAPACITIES: NormativeCapacity[] = [
  {
    place_slug: 'dunas-do-jalapao',
    aliases: ['dunas-do-jalapao', 'dunas'],
    place_name: 'Dunas do Jalapao',
    place_type: 'atrativo_cultural',
    capacity_instantaneous: null,
    capacity_daily: 300,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
    capacity_status: 'revogada',
    managing_authority: 'pej_naturatins',
    version: 1,
    effective_from: '2021-07-09T03:00:00.000Z',
    effective_until: '2023-10-31T02:59:59.000Z',
    is_active: false,
    notes: 'Historico normativo revogado; preservado apenas para trilha de auditoria.',
  },
  {
    place_slug: 'dunas-do-jalapao',
    aliases: ['dunas-do-jalapao', 'dunas'],
    place_name: 'Dunas do Jalapao',
    place_type: 'atrativo_cultural',
    capacity_instantaneous: null,
    capacity_daily: 500,
    capacity_shifts: [
      { shift: 'manha', quota: 200, entry_window: '06:00-10:00', max_exit: '11:00' },
      { shift: 'tarde', quota: 300, entry_window: '14:00-17:30', max_exit: '18:30' },
    ],
    max_pax_per_guide: 12,
    source_norm:
      'IN Naturatins n. 010/2023 (DOE-TO 6.441, 31/10/2023), art. 3o — REVOGADA pelo art. 10 da IN Naturatins n. 02/2024',
    capacity_status: 'revogada',
    managing_authority: 'pej_naturatins',
    version: 2,
    effective_from: '2024-01-01T03:00:00.000Z',
    effective_until: '2024-05-20T02:59:59.000Z',
    is_active: false,
    notes: 'Historico normativo revogado; substituida pela IN Naturatins n. 02/2024.',
  },
  {
    place_slug: 'dunas-do-jalapao',
    aliases: ['dunas-do-jalapao', 'dunas'],
    place_name: 'Dunas do Jalapao',
    place_type: 'atrativo_cultural',
    capacity_instantaneous: null,
    capacity_daily: 600,
    capacity_shifts: [
      { shift: 'manha', quota: 200, entry_window: '06:00-10:00', max_exit: '11:00' },
      { shift: 'tarde', quota: 400, entry_window: '14:00-17:30', max_exit: '18:30' },
    ],
    max_pax_per_guide: 12,
    source_norm: 'IN Naturatins n. 02/2024 (DOE-TO 6.574, 21/05/2024), arts. 3o, 4o e 5o',
    capacity_status: 'normativa_vigente',
    managing_authority: 'pej_naturatins',
    version: 3,
    effective_from: '2024-05-21T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes:
      'Cota diaria vigente no PEJ: 600/dia (200 manha + 400 tarde; ate 15%/periodo desacompanhados; tolerancia 15 min).',
  },
  {
    place_slug: 'serra-do-espirito-santo',
    aliases: ['serra-do-espirito-santo', 'morro-do-espirito-santo'],
    place_name: 'Serra do Espirito Santo',
    place_type: 'atrativo_cultural',
    capacity_instantaneous: null,
    capacity_daily: 200,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
    capacity_status: 'revogada',
    managing_authority: 'pej_naturatins',
    version: 1,
    effective_from: '2021-07-09T03:00:00.000Z',
    effective_until: '2023-10-31T02:59:59.000Z',
    is_active: false,
    notes: 'Historico normativo revogado.',
  },
  {
    place_slug: 'serra-do-espirito-santo',
    aliases: ['serra-do-espirito-santo', 'morro-do-espirito-santo'],
    place_name: 'Serra do Espirito Santo',
    place_type: 'atrativo_cultural',
    capacity_instantaneous: null,
    capacity_daily: 250,
    capacity_shifts: [
      { shift: 'manha', quota: null, entry_window: '05:00-09:00', max_exit: null },
      { shift: 'tarde', quota: null, entry_window: '14:00-16:00', max_exit: null },
    ],
    max_pax_per_guide: 12,
    source_norm:
      'IN Naturatins n. 010/2023 (DOE-TO 6.441, 31/10/2023), art. 3o — REVOGADA pelo art. 10 da IN Naturatins n. 02/2024',
    capacity_status: 'revogada',
    managing_authority: 'pej_naturatins',
    version: 2,
    effective_from: '2024-01-01T03:00:00.000Z',
    effective_until: '2024-05-20T02:59:59.000Z',
    is_active: false,
    notes: 'Historico normativo revogado; substituida pela IN Naturatins n. 02/2024.',
  },
  {
    place_slug: 'serra-do-espirito-santo',
    aliases: ['serra-do-espirito-santo', 'morro-do-espirito-santo'],
    place_name: 'Serra do Espirito Santo',
    place_type: 'atrativo_cultural',
    capacity_instantaneous: null,
    capacity_daily: 250,
    capacity_shifts: [
      { shift: 'manha', quota: null, entry_window: '05:00-09:00', max_exit: null },
      { shift: 'tarde', quota: null, entry_window: '14:00-16:00', max_exit: null },
    ],
    max_pax_per_guide: 12,
    source_norm: 'IN Naturatins n. 02/2024 (DOE-TO 6.574, 21/05/2024), arts. 3o, 4o e 5o',
    capacity_status: 'normativa_vigente',
    managing_authority: 'pej_naturatins',
    version: 3,
    effective_from: '2024-05-21T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes: 'Cota diaria vigente no PEJ: 250/dia (ate 15%/periodo desacompanhados).',
  },
  {
    place_slug: 'cachoeira-da-velha',
    aliases: ['cachoeira-da-velha'],
    place_name: 'Cachoeira da Velha',
    place_type: 'cachoeira',
    capacity_instantaneous: null,
    capacity_daily: 300,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
    capacity_status: 'revogada',
    managing_authority: 'apa_jalapao',
    version: 1,
    effective_from: '2021-07-09T03:00:00.000Z',
    effective_until: '2023-10-31T02:59:59.000Z',
    is_active: false,
    notes: 'Referencia historica revogada; APA Jalapao sem cota diaria fixada na IN 02/2024.',
  },
  {
    place_slug: 'cachoeira-da-velha',
    aliases: ['cachoeira-da-velha'],
    place_name: 'Cachoeira da Velha',
    place_type: 'cachoeira',
    capacity_instantaneous: null,
    capacity_daily: null,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'APA Jalapao — sem cota diaria vigente apos revogacao da INC 03/2021; limite de grupo: Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o',
    capacity_status: 'estimativa_operacional',
    managing_authority: 'apa_jalapao',
    version: 2,
    effective_from: '2024-05-21T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes: 'Aguarda nova norma da APA Jalapao ou licenca ambiental individual.',
  },
  {
    place_slug: 'prainha-do-rio-novo',
    aliases: ['prainha-do-rio-novo', 'prainha-rio-novo'],
    place_name: 'Prainha do Rio Novo',
    place_type: 'praia_fluvial',
    capacity_instantaneous: null,
    capacity_daily: 300,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'INC NATURATINS/ADETUC n. 03/2021 (DOE-TO 5.883, 09/07/2021), art. 7o — REVOGADA pelo art. 10 da IN Naturatins n. 010/2023',
    capacity_status: 'revogada',
    managing_authority: 'apa_jalapao',
    version: 1,
    effective_from: '2021-07-09T03:00:00.000Z',
    effective_until: '2023-10-31T02:59:59.000Z',
    is_active: false,
    notes: 'Referencia historica revogada; prainha na APA Jalapao.',
  },
  {
    place_slug: 'prainha-do-rio-novo',
    aliases: ['prainha-do-rio-novo', 'prainha-rio-novo'],
    place_name: 'Prainha do Rio Novo',
    place_type: 'praia_fluvial',
    capacity_instantaneous: null,
    capacity_daily: null,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'APA Jalapao — sem cota diaria vigente apos revogacao da INC 03/2021; tipo praia_fluvial (Dianopolis Lei 1.558/2023, art. 3o; territorio ASCOFAGAITA)',
    capacity_status: 'estimativa_operacional',
    managing_authority: 'apa_jalapao',
    version: 2,
    effective_from: '2024-05-21T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes: 'Aguarda nova norma da APA Jalapao ou licenca ambiental/acordo comunitario.',
  },
  {
    place_slug: 'cachoeira-da-formiga',
    aliases: ['cachoeira-da-formiga', 'cachoeira-do-formiga'],
    place_name: 'Cachoeira da Formiga',
    place_type: 'cachoeira',
    capacity_instantaneous: 25,
    capacity_daily: null,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'Estimativa operacional unificada (piloto de campo) — pendente conferencia da Licenca Ambiental individual no Naturatins (SNUC art. 15, par. 4o; Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)',
    capacity_status: 'estimativa_operacional',
    managing_authority: 'privado',
    version: 1,
    effective_from: '2026-11-22T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes:
      'Unifica o limite simultaneo em 25 banhistas entre app Flutter e Hub (elimina divergencia 25 vs 100) ate conferencia da Licenca Ambiental Naturatins.',
  },
  {
    place_slug: 'fervedouro-da-ceica',
    aliases: ['fervedouro-da-ceica', 'fervedouro-ceica'],
    place_name: 'Fervedouro da Ceica',
    place_type: 'fervedouro',
    capacity_instantaneous: 10,
    capacity_daily: null,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins (Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)',
    capacity_status: 'estimativa_operacional',
    managing_authority: 'privado',
    version: 1,
    effective_from: '2026-11-22T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes:
      'Limite operacional simultaneo na agua (ciclo de referencia 20 min); nao equivale a capacidade de suporte ambiental.',
  },
  {
    place_slug: 'fervedouro-buritis',
    aliases: ['fervedouro-buritis', 'fervedouro-do-buritis', 'fervedouro-dos-buritis'],
    place_name: 'Fervedouro Buritis',
    place_type: 'fervedouro',
    capacity_instantaneous: 10,
    capacity_daily: null,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins (Lei Mun. Mateiros n. 174/2019, art. 1o, par. 3o)',
    capacity_status: 'estimativa_operacional',
    managing_authority: 'privado',
    version: 1,
    effective_from: '2026-11-22T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes:
      'Limite operacional simultaneo na agua (ciclo de referencia 20 min); unifica seletor, painel gestor e operacao.',
  },
  {
    place_slug: 'fervedouro-beija-flor',
    aliases: ['fervedouro-beija-flor', 'fervedouro-do-beija-flor'],
    place_name: 'Fervedouro Beija-Flor',
    place_type: 'fervedouro',
    capacity_instantaneous: 10,
    capacity_daily: null,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'Estimativa operacional (piloto 06/09/2026, ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins',
    capacity_status: 'estimativa_operacional',
    managing_authority: 'privado',
    version: 1,
    effective_from: '2026-11-22T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes:
      'Limite operacional simultaneo na agua validado em piloto de campo; pendente conferencia da Licenca Ambiental Naturatins.',
  },
  {
    place_slug: 'fervedouro-do-encanto',
    aliases: ['fervedouro-do-encanto', 'fervedouro-encanto'],
    place_name: 'Fervedouro do Encanto',
    place_type: 'fervedouro',
    capacity_instantaneous: 10,
    capacity_daily: null,
    capacity_shifts: null,
    max_pax_per_guide: 10,
    source_norm:
      'Estimativa operacional (ciclo 20 min) — pendente conferencia da Licenca Ambiental individual no Naturatins',
    capacity_status: 'estimativa_operacional',
    managing_authority: 'privado',
    version: 1,
    effective_from: '2026-11-22T03:00:00.000Z',
    effective_until: null,
    is_active: true,
    notes:
      'Limite operacional simultaneo na agua; pendente conferencia da Licenca Ambiental Naturatins.',
  },
];

function positiveOrNull(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

function isUsable(entry: NormativeCapacity): boolean {
  return entry.is_active === true && entry.capacity_status !== 'revogada';
}

function matchesSlug(entry: NormativeCapacity, targetSlug: string): boolean {
  if (normalizePlaceSlug(entry.place_slug) === targetSlug) return true;
  if (Array.isArray(entry.aliases)) {
    for (const alias of entry.aliases) {
      if (normalizePlaceSlug(alias) === targetSlug) return true;
    }
  }
  return normalizePlaceSlug(entry.place_name) === targetSlug;
}

function pickHighestVersion(entries: NormativeCapacity[]): NormativeCapacity | null {
  let best: NormativeCapacity | null = null;
  for (const entry of entries) {
    if (!best || entry.version > best.version) {
      best = entry;
    }
  }
  return best;
}

export async function fetchNormativeCapacities(): Promise<NormativeCapacity[]> {
  try {
    const records = await pb.collection('normative_capacities').getFullList<NormativeCapacity>({
      filter: 'is_active = true',
      sort: 'place_slug,-version',
    });
    return records;
  } catch {
    // Fallback offline / servidor anterior à migration AUD-2 usa tabela canônica embarcada.
    return [];
  }
}

export function resolveEffectiveCapacity(
  place: Pick<Place, 'id' | 'name' | 'capacity_total'>,
  remoteEntries: NormativeCapacity[] = [],
): EffectiveCapacity {
  const slug = normalizePlaceSlug(place.name);
  const activeRemote = remoteEntries.filter(isUsable);

  let match: NormativeCapacity | null = null;
  if (activeRemote.length > 0) {
    if (place.id) {
      match = pickHighestVersion(activeRemote.filter((e) => e.place_id === place.id));
    }
    if (!match) {
      match = pickHighestVersion(activeRemote.filter((e) => matchesSlug(e, slug)));
    }
  }

  if (!match) {
    match = pickHighestVersion(
      DEFAULT_NORMATIVE_CAPACITIES.filter((e) => isUsable(e) && matchesSlug(e, slug)),
    );
  }

  if (!match) {
    return {
      instantaneousLimit: place.capacity_total,
      dailyQuota: null,
      shifts: [],
      maxPaxPerGuide: null,
      sourceNorm: null,
      capacityStatus: 'cadastro_local',
      managingAuthority: null,
      version: null,
      effectiveFrom: null,
      isFromNormativeTable: false,
    };
  }

  const instantaneous = positiveOrNull(match.capacity_instantaneous) ?? place.capacity_total;
  const shifts: CapacityShift[] = Array.isArray(match.capacity_shifts)
    ? match.capacity_shifts
    : [];

  return {
    instantaneousLimit: instantaneous,
    dailyQuota: positiveOrNull(match.capacity_daily),
    shifts,
    maxPaxPerGuide: positiveOrNull(match.max_pax_per_guide),
    sourceNorm: match.source_norm || null,
    capacityStatus: match.capacity_status,
    managingAuthority: match.managing_authority ?? null,
    version: match.version,
    effectiveFrom: match.effective_from || null,
    isFromNormativeTable: true,
  };
}

export function capacityStatusLabel(status: CapacityStatus | 'cadastro_local'): string {
  switch (status) {
    case 'normativa_vigente':
      return 'Norma vigente';
    case 'licenca_ambiental':
      return 'Licença ambiental';
    case 'estimativa_operacional':
      return 'Estimativa operacional';
    default:
      return 'Cadastro local';
  }
}
