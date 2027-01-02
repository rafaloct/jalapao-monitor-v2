'use client';

/**
 * Telão territorial — quadro de "partidas" de aeroporto.
 *
 * Palco 1920×1080 (TvStage). O quadro ocupa a tela (ou divide com o mapa,
 * conforme o layout escolhido), em páginas que viram sozinhas no ritmo
 * configurado. Embaixo, os totais do recorte filtrado e uma faixa de avisos
 * correndo (lotados, filas longas). Filtros e layout vêm da URL (tv-filters)
 * e são trocados pelos controles do operador (TvControls).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CapacityLevel } from '@/lib/types';
import type { SituationLevel } from '@/lib/public-attractions';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { Rich } from '@/components/Rich';
import { ATRATIVOS_I18N, interpolate, type AtrativosLang } from '@/lib/atrativos-i18n';
import { territoryMapLabels } from '@/lib/fila-i18n';
import { localizeOffer } from '@/lib/offer-i18n';
import { TV_I18N, type TvDictionary } from '@/lib/tv-i18n';
import type { PlaceType } from '@/lib/types';
import type { TvPlaceSummary, TvTerritorySnapshot } from '@/lib/tv-metrics';
import type { HospitalityMarker, MapMarkerProjection } from '@/lib/map-projection';
import {
  OUTRAS_REGIOES,
  applyTvFilters,
  placeRegion,
  regionShortLabel,
  type TvFilters,
} from '@/lib/tv-filters';
import TerritoryMap from '@/components/mapa/TerritoryMap';
import { SITUATION_MARKER } from '@/lib/situation-colors';
import { TvPlaceGlyph } from './TvPlaceGlyph';
import { FlapDigits, FlapWord } from './TvFlap';
import { TvControls } from './TvControls';
import { placeIdForSlug, takeLastFocusedPlace, useTvFocus } from './tv-focus';
import { isAttraction } from '@/lib/territory-totals';
import { TvFlowScene, TvNumbersScene, TvOriginScene, TvPressureScene } from './TvScenes';
import type { ArrivalRecord } from '@/lib/tv-insights';
import type { PublicDailyOffer } from '@/lib/daily-offers';
import { fmtTimeBRT } from '@/lib/tz';

interface TvTerritoryViewProps {
  snapshot: TvTerritorySnapshot;
  filters: TvFilters;
  mapMarkers?: MapMarkerProjection[];
  /** Pousadas/restaurantes com coordenada própria (camada à parte). */
  hospitalityMarkers?: HospitalityMarker[];
  /** placeId → miniatura da foto, para o marcador do mapa e a linha do quadro. */
  markerPhotos?: Record<string, string>;
  /** Chegadas dos últimos 30 dias (origem, fluxo comparado). */
  arrivals?: ArrivalRecord[];
  offers?: PublicDailyOffer[];
  nowMs: number;
}

/** Tempo de cada cena que não é o quadro. */
const SCENE_MS = 18_000;

export const LEVEL_TONE: Record<
  CapacityLevel,
  { chip: string; bar: string; text: string; flap: string; seg: string }
> = {
  ok: {
    chip: 'bg-[#163B26] text-[#9AF0B8] ring-[#4ADE80]/40',
    bar: 'bg-[#34D399]',
    text: 'text-[#F4F1EA]',
    flap: 'text-[#34D399]',
    seg: 'bg-[#34D399]',
  },
  warn: {
    chip: 'bg-[#3D2F0C] text-[#FDE68A] ring-[#F7C948]/50',
    bar: 'bg-[#FFC83D]',
    text: 'text-[#FFD66B]',
    flap: 'text-[#FFC83D]',
    seg: 'bg-[#FFC83D]',
  },
  critical: {
    chip: 'bg-[#4A1717] text-[#FECACA] ring-[#F87171]/60',
    bar: 'bg-[#FF5A4E]',
    text: 'text-[#FF8A80]',
    flap: 'text-[#FF5A4E]',
    seg: 'bg-[#FF5A4E]',
  },
};

/**
 * Situação do quadro = mesma régua da página pública (computeSituation), para
 * o mesmo atrativo não aparecer "Movimentado" no celular e "Livre" no telão.
 */
const SITUATION_LEVEL: Record<SituationLevel, CapacityLevel | null> = {
  livre: 'ok',
  movimentado: 'warn',
  lotado: 'critical',
  sem_registro: null,
  fechado: null,
};

const NO_RECORD_TONE = {
  chip: 'bg-[#232428] text-[#D6D3CE] ring-[#8B8A86]/40',
  bar: 'bg-[#8B8A86]',
  text: 'text-[#BDBAB4]',
  flap: 'text-[#BDBAB4]',
  seg: 'bg-[#8B8A86]',
};

function situationTone(level: SituationLevel) {
  const lv = SITUATION_LEVEL[level];
  return lv ? LEVEL_TONE[lv] : NO_RECORD_TONE;
}

const SEGMENTS = 10;
const ROWS_PER_PAGE = 9;

// Colunas: foto | atrativo | (tipo | região) | agora | ocupação | fila | situação
const GRID_NARROW = 'grid-cols-[52px_minmax(0,1fr)_150px_140px_80px_200px]';
const GRID_WIDE = 'grid-cols-[52px_minmax(0,1fr)_210px_210px_150px_210px_100px_200px]';

/** Palavra curta da placa: a mesma da página pública, com "sem registro" e "fechado" abreviados. */
function boardStatus(level: SituationLevel, lang: AtrativosLang): string {
  if (level === 'sem_registro') return TV_I18N[lang].noRecord;
  if (level === 'fechado') return TV_I18N[lang].closed;
  return ATRATIVOS_I18N[lang].situation[level];
}

/** Resumo legível do recorte, para o cabeçalho do quadro. */
export function describeFilters(f: TvFilters, lang: AtrativosLang): string {
  const t = TV_I18N[lang];
  const types = ATRATIVOS_I18N[lang].placeType;
  const status = { ok: 'livre', warn: 'movimentado', critical: 'lotado' } as const;
  const parts: string[] = [];
  parts.push(f.tipos.length ? f.tipos.map((type) => types[type as PlaceType]?.plural ?? '').filter(Boolean).join(' · ') : t.board.all);
  if (f.regioes.length) parts.push(f.regioes.map((r) => regionShortLabel(r, t.otherRegions)).join(' · '));
  if (f.situacoes.length) {
    parts.push(f.situacoes.map((s) => ATRATIVOS_I18N[lang].situation[status[s]]).join(' · '));
  }
  if (f.soMovimento) parts.push(t.board.withPeople);
  return parts.join('  /  ');
}

/** Barra de ocupação em segmentos, como medidor de painel. */
function Segments({ ratio, level }: { ratio: number | null; level: CapacityLevel }) {
  if (ratio === null) return null;
  const lit = ratio <= 0 ? 0 : Math.max(1, Math.min(SEGMENTS, Math.round(ratio * SEGMENTS)));
  return (
    <span className="flex gap-[3px]" aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span
          key={i}
          className={`h-[26px] w-[10px] rounded-[2px] ${i < lit ? LEVEL_TONE[level].seg : 'bg-[#232428]'}`}
        />
      ))}
    </span>
  );
}

function BoardRow({
  item,
  index,
  photo,
  wide,
  onSelect,
}: {
  item: TvPlaceSummary;
  index: number;
  photo?: string;
  wide: boolean;
  onSelect: (placeId: string) => void;
}) {
  const { lang } = useAtrativosLang();
  const typeLabel = ATRATIVOS_I18N[lang].placeType[item.place.type].singular;
  const { place, insidePax, queuePax, situation } = item;
  const status = boardStatus(situation.level, lang);
  const tone = situationTone(situation.level);
  const noRecord = (situation.level === 'sem_registro' || situation.level === 'fechado') && insidePax === 0;
  const pct = place.occupancyRatio === null ? null : Math.min(999, Math.round(place.occupancyRatio * 100));
  const delay = index * 55;
  const regionId = placeRegion(place.id);
  const region = regionId === OUTRAS_REGIOES ? null : regionShortLabel(regionId);
  return (
    <li data-board-row={place.id}>
      {/* A linha inteira é o alvo: toque, clique, Enter ou OK do controle abrem o foco. */}
      <button
        type="button"
        data-row-button={place.id}
        onClick={() => onSelect(place.id)}
        aria-label={interpolate(TV_I18N[lang].board.seeCloser, { name: place.name, status })}
        className={`w-full text-left grid items-center gap-5 px-6 h-[66px] ${index % 2 ? 'bg-[#111214]' : 'bg-[#0D0E10]'} ${
          wide ? GRID_WIDE : GRID_NARROW
        } hover:bg-[#1A1B1E] focus-visible:outline-none focus-visible:ring-[5px] focus-visible:ring-inset focus-visible:ring-[#FFC83D] motion-safe:animate-[tvrow_.5s_cubic-bezier(.2,.7,.3,1)_both]`}
        style={{ animationDelay: `${delay}ms` }}
      >
      <TvPlaceGlyph place={place} size="sm" photo={photo} />
      <div className="min-w-0">
        <p className="text-[29px] leading-[1.1] font-bold text-[#F4F1EA] truncate" title={place.name}>
          {place.name}
        </p>
        {!wide && (
          <p className="text-[18px] text-[#8B8A86] truncate">
            {typeLabel}
            {region ? ` · ${region}` : ''}
          </p>
        )}
      </div>
      {wide && <p className="text-[22px] text-[#BDBAB4] truncate">{typeLabel}</p>}
      {wide && <p className="text-[22px] text-[#BDBAB4] truncate">{region ?? '—'}</p>}
      <div className="flex items-baseline justify-end gap-2 tabular-nums">
        {noRecord ? (
          // Zero sem medição não é dado: traço, como na fila vazia.
          <span className="text-[24px] text-[#8B8A86]">—</span>
        ) : (
          <FlapDigits key={insidePax} value={insidePax} size="sm" tone={tone.text} delayMs={delay} />
        )}
        <span className="text-[20px] font-semibold text-[#8B8A86] tabular-nums">/{place.capacity_total}</span>
      </div>
      <div className="flex items-center gap-3">
        <Segments ratio={place.occupancyRatio} level={SITUATION_LEVEL[situation.level] ?? 'ok'} />
        {wide && (
          <span className="w-[56px] text-right text-[20px] font-semibold text-[#BDBAB4] tabular-nums">
            {pct === null ? '' : `${pct}%`}
          </span>
        )}
      </div>
      <div className="text-right">
        {queuePax > 0 ? (
          <FlapDigits key={queuePax} value={queuePax} size="sm" tone="text-[#FFC83D]" delayMs={delay} />
        ) : (
          <span className="text-[24px] text-[#8B8A86]">—</span>
        )}
      </div>
      <div className="flex justify-end items-center gap-2.5">
        {situation.level === 'lotado' && (
          <span
            className="w-3 h-3 rounded-full bg-[#FF5A4E] motion-safe:animate-[tvblink_1.6s_ease-in-out_infinite]"
            aria-hidden="true"
          />
        )}
        <FlapWord text={status} tone={tone.flap} delayMs={delay + 120} className="w-[196px]" />
      </div>
      </button>
    </li>
  );
}

/** Em que cena o telão está, entre as escolhidas. */
function SceneDots({ scenes, active }: { scenes: readonly string[]; active: number }) {
  return (
    <span className="flex items-center gap-2 shrink-0" aria-hidden="true">
      {scenes.map((c, i) => (
        <span
          key={c}
          className={`h-2.5 rounded-sm transition-all ${i === active ? 'w-10 bg-[#FFC83D]' : 'w-4 bg-[#33343A]'}`}
        />
      ))}
    </span>
  );
}

function BoardHeader({ wide, t }: { wide: boolean; t: TvDictionary['board'] }) {
  const cell = 'text-[15px] font-bold uppercase tracking-[0.22em] text-[#FFC83D]';
  return (
    <div
      className={`grid items-center gap-5 px-6 h-[46px] bg-[#16130A] border-b-2 border-[#FFC83D]/70 ${
        wide ? GRID_WIDE : GRID_NARROW
      }`}
    >
      <span />
      <span className={cell}>{t.attraction}</span>
      {wide && <span className={cell}>{t.type}</span>}
      {wide && <span className={cell}>{t.municipality}</span>}
      <span className={`${cell} text-right`}>{t.now}</span>
      <span className={cell}>{t.occupancy}</span>
      <span className={`${cell} text-right`}>{t.queue}</span>
      <span className={`${cell} text-right`}>{t.status}</span>
    </div>
  );
}

function Total({ label, value, unit, tone }: { label: string; value: number; unit: string; tone?: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="text-[15px] font-bold uppercase tracking-[0.22em] text-[#8B8A86]">{label}</span>
      <FlapDigits
        key={value}
        value={value}
        minDigits={value >= 1000 ? 4 : value >= 100 ? 3 : 2}
        size="sm"
        tone={tone}
      />
      <span className="text-[18px] text-[#8B8A86]">{unit}</span>
    </div>
  );
}

export function TvTerritoryView({
  snapshot,
  filters,
  mapMarkers = [],
  hospitalityMarkers = [],
  markerPhotos,
  arrivals = [],
  offers = [],
  nowMs,
}: TvTerritoryViewProps) {
  const { lang } = useAtrativosLang();
  const t = TV_I18N[lang];
  const wide = filters.layout === 'quadro';

  const rows = useMemo(() => applyTvFilters(snapshot.places, filters), [snapshot.places, filters]);
  const pages = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const [page, setPage] = useState(0);

  const scenes = filters.cenas;
  const [sceneIdx, setSceneIdx] = useState(0);
  const scene = scenes[sceneIdx % scenes.length];

  // Filtro novo volta para o começo.
  useEffect(() => {
    setPage(0);
    setSceneIdx(0);
  }, [filters]);

  const current = page % pages;
  const visible = rows.slice(current * ROWS_PER_PAGE, (current + 1) * ROWS_PER_PAGE);

  /**
   * Avança: no quadro, página por página; depois da última, a próxima cena.
   * Demais cenas: direto para a próxima.
   */
  const next = useCallback(() => {
    if (scene === 'quadro' && current + 1 < pages) {
      setPage(current + 1);
      return;
    }
    setPage(0);
    setSceneIdx((i) => (i + 1) % scenes.length);
  }, [scene, current, pages, scenes.length]);

  const prev = useCallback(() => {
    if (scene === 'quadro' && current > 0) {
      setPage(current - 1);
      return;
    }
    setPage(0);
    setSceneIdx((i) => (i - 1 + scenes.length) % scenes.length);
  }, [scene, current, scenes.length]);

  // Com alguém escolhendo um atrativo (foco de teclado/controle no quadro),
  // a página não vira debaixo do dedo.
  const [choosing, setChoosing] = useState(false);
  const focusPlace = useTvFocus();
  const boardRef = useRef<HTMLUListElement | null>(null);

  // Relógio da cena: reinicia a cada troca (manual ou automática).
  useEffect(() => {
    if (choosing) return;
    if (scenes.length <= 1 && (scene !== 'quadro' || pages <= 1)) return;
    const t = setTimeout(next, scene === 'quadro' ? filters.ritmo * 1000 : SCENE_MS);
    return () => clearTimeout(t);
  }, [next, scene, scenes.length, pages, filters.ritmo, page, sceneIdx, choosing]);

  // Sem tipo escolhido, tudo que é soma conta só atrativos (pousada e
  // restaurante são segmentos à parte); com tipo escolhido, o que a TV mostra.
  const counted = useMemo(
    () => (filters.tipos.length ? rows : rows.filter((r) => isAttraction(r.place.type))),
    [rows, filters.tipos],
  );
  const others = rows.length - counted.length;
  const othersOnSite = useMemo(() => {
    const ids = new Set(counted.map((r) => r.place.id));
    return rows.reduce((s, r) => (ids.has(r.place.id) ? s : s + r.insidePax + r.queuePax), 0);
  }, [rows, counted]);

  // Totais do recorte filtrado.
  const totals = useMemo(() => {
    let onSite = 0;
    let queue = 0;
    let today = 0;
    let full = 0;
    for (const r of counted) {
      // Lotação = no recurso + na fila do local (decisão 12/12).
      onSite += r.insidePax + r.queuePax;
      queue += r.queuePax;
      today += r.place.todayPax;
      if (r.situation.level === 'lotado') full += 1;
    }
    return { onSite, queue, today, full };
  }, [counted]);

  const ticker = useMemo(() => {
    const tick = TV_I18N[lang].ticker;
    const items: { id: string; text: string }[] = [];
    for (const r of rows) {
      if (r.situation.level === 'lotado') {
        items.push({ id: `f-${r.place.id}`, text: interpolate(tick.full, { name: r.place.name }) });
      }
      if (r.queuePax > 0) {
        items.push({
          id: `q-${r.place.id}`,
          text:
            interpolate(r.queuePax === 1 ? tick.queueOne : tick.queueMany, { name: r.place.name, count: r.queuePax }) +
            // Tempo já esperado pelo grupo mais antigo, não previsão.
            (r.maxQueueWaitMin > 0 ? interpolate(tick.waiting, { minutes: r.maxQueueWaitMin }) : ''),
        });
      }
    }
    const visible = new Set(rows.map((r) => r.place.id));
    for (const offer of offers.filter((item) => visible.has(item.place.placeId))) {
      const text = localizeOffer(offer, lang);
      const until = interpolate(tick.until, { time: fmtTimeBRT(new Date(offer.validTo)) });
      items.push({
        id: `o-${offer.place.placeId}-${offer.validTo}`,
        text: `${offer.place.name}: ${[text.title, text.price, until].filter(Boolean).join(' · ')}`,
      });
    }
    if (items.length === 0) {
      // "Livres" só quando todos foram medidos há pouco; senão, sem afirmar.
      const allFree = rows.length > 0 && rows.every((r) => r.situation.level === 'livre');
      items.push({
        id: 'calm',
        text: allFree ? tick.allFree : tick.calm,
      });
    }
    items.push({ id: 'src', text: tick.source });
    return items;
  }, [rows, offers, lang]);

  const visibleIds = useMemo(() => new Set(rows.map((r) => r.place.id)), [rows]);
  const scopedArrivals = useMemo(() => {
    const ids = new Set(counted.map((r) => r.place.id));
    return arrivals.filter((a) => ids.has(a.placeId));
  }, [arrivals, counted]);
  const sceneLabel = t.scenes[scene];
  const boardCount = [
    filters.tipos.length
      ? interpolate(counted.length === 1 ? t.board.placesOne : t.board.places, { count: counted.length })
      : String(counted.length),
    others > 0 && interpolate(others === 1 ? t.board.othersOne : t.board.othersMany, { count: others }),
  ]
    .filter(Boolean)
    .join(' ');
  const filteredMarkers = useMemo(
    () => mapMarkers.filter((m) => visibleIds.has(m.placeId)),
    [mapMarkers, visibleIds],
  );
  // Hospedagem/gastronomia: sem filtro de tipo aparece tudo; com filtro,
  // só os tipos escolhidos (ex.: só pousadas).
  const filteredHospitality = useMemo(
    () =>
      filters.tipos.length === 0
        ? hospitalityMarkers
        : hospitalityMarkers.filter((h) => filters.tipos.includes(h.type)),
    [hospitalityMarkers, filters.tipos],
  );

  // Voltando do foco ("Ver território inteiro"/Esc): o foco de teclado volta à
  // linha de onde a pessoa saiu, na página certa — o controle remoto não se perde.
  const [restoreId] = useState(() => takeLastFocusedPlace());
  useEffect(() => {
    if (!restoreId) return;
    const idx = rows.findIndex((r) => r.place.id === restoreId);
    if (idx >= 0) setPage(Math.floor(idx / ROWS_PER_PAGE));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na montagem
  }, []);
  useEffect(() => {
    if (!restoreId) return;
    const el = boardRef.current?.querySelector<HTMLButtonElement>(`[data-row-button="${restoreId}"]`);
    el?.focus();
  }, [restoreId, current]);

  const onMarkerClick = useCallback(
    (slug: string) => {
      const id = placeIdForSlug(mapMarkers, slug);
      if (id) focusPlace(id);
    },
    [mapMarkers, focusPlace],
  );

  /** Setas ↑/↓ andam entre as linhas (←/→ seguem virando a página). */
  const onBoardKey = useCallback((e: React.KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const btns = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-row-button]'));
    const at = btns.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'ArrowDown' ? Math.min(btns.length - 1, at + 1) : Math.max(0, at - 1);
    btns[at < 0 ? 0 : to]?.focus();
    e.preventDefault();
  }, []);

  const controlPlaces = useMemo(
    () => snapshot.places.map(({ place }) => ({ id: place.id, name: place.name, type: place.type })),
    [snapshot.places],
  );

  return (
    <main id="conteudo-tv" className="flex-1 min-h-0 flex flex-col bg-[#08090A]">
      <h1 className="sr-only">{t.board.srTitle}</h1>

      {scene !== 'quadro' && (
        <div className="shrink-0 flex items-center justify-between gap-6 px-8 pt-6">
          <p className="text-[26px] font-bold text-[#ECEAE6] truncate">
            <span className="text-[#FFC83D] uppercase tracking-[0.12em]">{sceneLabel}</span>
            <span className="ml-4 text-[22px] font-semibold text-[#8B8A86]">{describeFilters(filters, lang)}</span>
          </p>
          <SceneDots scenes={scenes} active={sceneIdx % scenes.length} />
        </div>
      )}
      {scene === 'pressao' ? (
        <div key="pressao" className="flex-1 min-h-0 px-8 pt-5 motion-safe:animate-[tvfade_.5s_ease-out]">
          <TvPressureScene rows={counted} />
        </div>
      ) : scene === 'numeros' ? (
        <div key="numeros" className="flex-1 min-h-0 px-8 pt-5 motion-safe:animate-[tvfade_.5s_ease-out]">
          <TvNumbersScene rows={rows} townRows={counted} />
        </div>
      ) : scene === 'origem' ? (
        <div key="origem" className="flex-1 min-h-0 px-8 pt-5 motion-safe:animate-[tvfade_.5s_ease-out]">
          <TvOriginScene arrivals={scopedArrivals} nowMs={nowMs} />
        </div>
      ) : scene === 'fluxo' ? (
        <div key="fluxo" className="flex-1 min-h-0 px-8 pt-5 motion-safe:animate-[tvfade_.5s_ease-out]">
          <TvFlowScene arrivals={scopedArrivals} nowMs={nowMs} />
        </div>
      ) : (
      <div className="flex-1 min-h-0 flex gap-6 px-8 pt-6">
        {/* Quadro */}
        <section
          aria-label={t.board.label}
          className={`min-h-0 flex flex-col overflow-hidden ring-1 ring-[#2C2E33] bg-[#0D0E10] ${
            wide ? 'flex-1' : 'w-[1290px] shrink-0'
          }`}
        >
          <div className="flex items-center justify-between gap-6 px-6 h-[50px] bg-[#0B0B0C]">
            <p className="text-[22px] font-semibold text-[#ECEAE6] truncate">
              <span className="text-[#FFC83D]">▸</span> {describeFilters(filters, lang)}
              <span className="ml-3 text-[#8B8A86] tabular-nums">{boardCount}</span>
              <span className="ml-3 text-[#FFC83D]/85 font-medium">{t.board.tapHint}</span>
            </p>
            {scenes.length > 1 && <SceneDots scenes={scenes} active={sceneIdx % scenes.length} />}
            {pages > 1 && (
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-[20px] font-semibold text-[#8B8A86] tabular-nums tracking-wider">
                  {interpolate(t.board.page, { current: current + 1, total: pages })}
                </span>
                <span className="flex gap-1.5" aria-hidden="true">
                  {Array.from({ length: pages }, (_, i) => (
                    <span
                      key={i}
                      className={`h-2 rounded-full transition-all ${i === current ? 'w-8 bg-[#FFC83D]' : 'w-2 bg-[#33343A]'}`}
                    />
                  ))}
                </span>
              </div>
            )}
          </div>
          <BoardHeader wide={wide} t={t.board} />
          {visible.length === 0 ? (
            <div className="flex-1 grid place-items-center text-center px-10">
              <div className="space-y-3">
                <p className="text-[34px] font-bold text-[#ECEAE6]">{t.board.noneTitle}</p>
                <p className="text-[22px] text-[#8B8A86] [&_strong]:font-semibold [&_strong]:text-[#FFC83D]">
                  <Rich text={t.board.noneBody} />
                </p>
              </div>
            </div>
          ) : (
            <ul
              key={`${current}-${rows.length}`}
              ref={boardRef}
              className="flex-1 min-h-0"
              onKeyDown={onBoardKey}
              onFocus={() => setChoosing(true)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setChoosing(false);
              }}
            >
              {visible.map((item, i) => (
                <BoardRow
                  key={item.place.id}
                  item={item}
                  index={i}
                  photo={markerPhotos?.[item.place.id]}
                  wide={wide}
                  onSelect={focusPlace}
                />
              ))}
            </ul>
          )}
        </section>

        {/* Mapa */}
        {!wide && (
          <section aria-label={t.board.mapLabel} className="flex-1 min-w-0 min-h-0 flex flex-col gap-3">
            <div className="flex-1 min-h-0 overflow-hidden ring-1 ring-[#2C2E33]">
              {filteredMarkers.length > 0 ? (
                <TerritoryMap
                  markers={filteredMarkers}
                  hospitality={filteredHospitality}
                  markerPhotos={markerPhotos}
                  height="100%"
                  variant="kiosk"
                  tiles="voyager"
                  onMarkerClick={onMarkerClick}
                  labels={territoryMapLabels(lang)}
                  lang={lang}
                />
              ) : (
                <div className="h-full grid place-items-center bg-[#0D0E10] text-[22px] text-[#8B8A86] px-8 text-center">
                  {t.board.noMap}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[16px] text-[#BDBAB4]">
              {/* Legenda = mesmas cores dos marcadores (situação da lista). */}
              {(['livre', 'movimentado', 'lotado', 'sem_registro', 'fechado'] as SituationLevel[]).map((lvl) => (
                <span key={lvl} className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    className="w-3.5 h-3.5 rounded-full"
                    style={{
                      background: SITUATION_MARKER[lvl].fill,
                      border: `2px ${SITUATION_MARKER[lvl].dash ? 'dashed' : 'solid'} #FBF9F5`,
                    }}
                    aria-hidden="true"
                  />
                  {ATRATIVOS_I18N[lang].situation[lvl]}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>

      )}

      {/* Totais + avisos */}
      <footer className="shrink-0 mt-4 border-t border-[#24262B] bg-[#0B0B0C]">
        <div className="flex items-center gap-10 px-8 h-[74px]">
          {filters.tipos.length === 0 && (
            <span className="shrink-0 rounded-md bg-[#232428] px-3 py-1.5 text-[17px] font-bold text-[#ECEAE6]">
              {t.totals.attractionsOnly}
            </span>
          )}
          <Total
            label={t.totals.onSite}
            value={totals.onSite}
            unit={t.totals.people}
            tone={totals.full > 0 ? 'text-[#FF8A80]' : 'text-[#34D399]'}
          />
          <Total label={t.totals.today} value={totals.today} unit={t.totals.visits} />
          <Total
            label={t.totals.inQueue}
            value={totals.queue}
            unit={t.totals.people}
            tone={totals.queue > 0 ? 'text-[#FFC83D]' : undefined}
          />
          <Total
            label={t.totals.full}
            value={totals.full}
            unit={totals.full === 1 ? t.totals.place : t.totals.places}
            tone={totals.full > 0 ? 'text-[#FF5A4E]' : undefined}
          />
          {others > 0 && <Total label={t.totals.others} value={othersOnSite} unit={t.totals.people} />}
        </div>
        <div className="relative h-[50px] overflow-hidden bg-[#FFC83D] text-[#14110A]">
          <span className="absolute left-0 top-0 bottom-0 z-10 flex items-center px-6 bg-[#14110A] text-[#FFC83D] text-[16px] font-bold uppercase tracking-[0.22em]">
            {t.ticker.label}
          </span>
          <div className="flex h-full w-max items-center whitespace-nowrap pl-[150px] motion-safe:animate-[tvticker_60s_linear_infinite]">
            {[0, 1].map((copy) => (
              <span key={copy} className="flex items-center" aria-hidden={copy === 1}>
                {ticker.map((t) => (
                  <span key={`${copy}-${t.id}`} className="flex items-center text-[21px] font-semibold">
                    <span className="mx-8 opacity-40">◆</span>
                    {t.text}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>
      </footer>

      <TvControls
        filters={filters}
        places={controlPlaces}
        focusedPlaceId={null}
        page={{ current, total: pages, onPrev: prev, onNext: next }}
      />
    </main>
  );
}
