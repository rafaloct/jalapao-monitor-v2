/**
 * Tabela declarativa de clusters/corredores do Território do Jalapão (PROX-01).
 *
 * Espelho 1:1 de `data/routes/jalapao_place_clusters_v1.json`.
 * "Perto" no Jalapão = mesmo corredor rodoviário, nunca raio geodésico
 * (spec `docs/contracts/nearby-attractions.md` §2.1).
 */

export const CLUSTERS_VERSION = '2026.12.09';

export type VisitWindowHint =
  | 'early_morning'
  | 'morning'
  | 'afternoon'
  | 'sunset'
  | 'night_exclusive'
  | 'all_day';

export interface PlaceCluster {
  cluster_id: string;
  label: string;
  corridor_refs: string[];
}

export interface PlaceClusterEntry {
  place_slug: string;
  cluster_id: string;
  visit_window_hint: VisitWindowHint;
}

export const JALAPAO_CLUSTERS: PlaceCluster[] = [
  {
    cluster_id: 'mateiros_fervedouros',
    label: 'Corredor de fervedouros de Mateiros',
    corridor_refs: ['mateiros_norte_to110'],
  },
  {
    cluster_id: 'mateiros_dunas_pej',
    label: 'Dunas e Parque Estadual do Jalapão',
    corridor_refs: ['pej_dunas'],
  },
  {
    cluster_id: 'sao_felix',
    label: 'São Félix e fervedouros do sul',
    corridor_refs: ['intermunicipal_mateiros_sao_felix'],
  },
  {
    cluster_id: 'lizarda_norte',
    label: 'APA Rio Novo e norte de Lizarda',
    corridor_refs: ['apa_rio_novo'],
  },
  {
    cluster_id: 'ponte_alta',
    label: 'Ponte Alta e cânions',
    corridor_refs: ['ponte_alta'],
  },
  {
    cluster_id: 'novo_acordo_retorno',
    label: 'Novo Acordo e retorno do Rio Sono',
    corridor_refs: ['novo_acordo_retorno'],
  },
  {
    cluster_id: 'taquarucu_pre',
    label: 'Taquaruçu e P.E. da Serra de Taquaruçu',
    corridor_refs: ['taquarucu_pre'],
  },
];

export const JALAPAO_PLACE_CLUSTER_ENTRIES: PlaceClusterEntry[] = [
  { place_slug: 'fervedouro-da-ceica', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'fervedouro-buritis', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'fervedouro-do-soninho', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'fervedouro-beija-flor', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'fervedouro-macaubas', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'fervedouro-encontro-das-aguas', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'fervedouro-rio-sono', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'fervedouro-do-alecrim', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'cachoeira-da-formiga', cluster_id: 'mateiros_fervedouros', visit_window_hint: 'all_day' },
  { place_slug: 'dunas-do-jalapao', cluster_id: 'mateiros_dunas_pej', visit_window_hint: 'sunset' },
  { place_slug: 'serra-do-espirito-santo', cluster_id: 'mateiros_dunas_pej', visit_window_hint: 'early_morning' },
  { place_slug: 'fervedouro-bela-vista', cluster_id: 'sao_felix', visit_window_hint: 'night_exclusive' },
  { place_slug: 'fervedouro-por-enquanto', cluster_id: 'sao_felix', visit_window_hint: 'night_exclusive' },
  { place_slug: 'fervedouro-do-encanto', cluster_id: 'sao_felix', visit_window_hint: 'all_day' },
  { place_slug: 'cachoeira-da-velha', cluster_id: 'lizarda_norte', visit_window_hint: 'all_day' },
  { place_slug: 'prainha-do-rio-novo', cluster_id: 'lizarda_norte', visit_window_hint: 'all_day' },
  { place_slug: 'canion-sussuapara', cluster_id: 'ponte_alta', visit_window_hint: 'morning' },
  { place_slug: 'pedra-furada', cluster_id: 'ponte_alta', visit_window_hint: 'afternoon' },
  { place_slug: 'lagoa-do-japones', cluster_id: 'ponte_alta', visit_window_hint: 'all_day' },
  { place_slug: 'serra-da-catedral', cluster_id: 'novo_acordo_retorno', visit_window_hint: 'early_morning' },
  { place_slug: 'ponte-rio-sono', cluster_id: 'novo_acordo_retorno', visit_window_hint: 'all_day' },
  { place_slug: 'poco-encantado', cluster_id: 'novo_acordo_retorno', visit_window_hint: 'all_day' },
  { place_slug: 'roncadeira', cluster_id: 'taquarucu_pre', visit_window_hint: 'all_day' },
  { place_slug: 'cachoeira-do-evilson', cluster_id: 'taquarucu_pre', visit_window_hint: 'all_day' },
];

export function clusterLabel(clusterId: string): string {
  return JALAPAO_CLUSTERS.find((c) => c.cluster_id === clusterId)?.label ?? clusterId;
}
