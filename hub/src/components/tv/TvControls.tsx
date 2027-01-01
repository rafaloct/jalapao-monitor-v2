'use client';

/**
 * Controles do operador do telão.
 *
 * Ficam escondidos: a tela pública mostra só o quadro. Mexer o mouse, tocar
 * a tela ou apertar uma tecla (inclusive no controle remoto da TV) mostra o
 * botão "Configurar"; ele some sozinho depois de alguns segundos parado.
 * Tudo que se escolhe aqui vai para a URL — "Copiar link" gera o endereço
 * para salvar como página inicial daquela TV.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTvFocus } from './tv-focus';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  Maximize,
  Minimize,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { ATRATIVOS_I18N, ATRATIVOS_LANGS, atrativosLocale, interpolate, type AtrativosDictionary } from '@/lib/atrativos-i18n';
import { TV_I18N } from '@/lib/tv-i18n';
import type { PlaceType } from '@/lib/types';
import {
  DEFAULT_TV_FILTERS,
  TV_REGION_IDS,
  TV_RITMOS,
  TV_SCENES,
  activeFilterCount,
  placeRegion,
  regionShortLabel,
  writeTvFilters,
  type TvFilters,
  type TvLevel,
  type TvSort,
} from '@/lib/tv-filters';

const IDLE_HIDE_MS = 6_000;

export interface TvControlPlace {
  id: string;
  name: string;
  type: string;
}

interface TvControlsProps {
  filters: TvFilters;
  places: TvControlPlace[];
  /** Atrativo em foco (?place=), ou null na visão do território. */
  focusedPlaceId: string | null;
  /** Página atual/total do quadro, para as setas. */
  page?: { current: number; total: number; onPrev: () => void; onNext: () => void };
}

const LEVEL_OPTIONS = [
  { id: 'ok', status: 'livre', dot: 'bg-[#34D399]' },
  { id: 'warn', status: 'movimentado', dot: 'bg-[#FFC83D]' },
  { id: 'critical', status: 'lotado', dot: 'bg-[#FF5A4E]' },
] as const satisfies readonly { id: TvLevel; status: keyof AtrativosDictionary['situation']; dot: string }[];

const SORT_OPTIONS = [
  { id: 'situacao', label: 'orderStatus' },
  { id: 'pessoas', label: 'orderPeople' },
  { id: 'nome', label: 'orderName' },
] as const satisfies readonly { id: TvSort; label: string }[];

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[15px] font-semibold ring-1 transition-colors ${
        active
          ? 'bg-[#FFC83D] text-[#14110A] ring-[#FFC83D]'
          : 'bg-[#17181B] text-[#D6D3CE] ring-[#2C2E33] hover:ring-[#FFC83D]/60'
      }`}
    >
      {active && <Check className="w-4 h-4" aria-hidden="true" />}
      {children}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-[#8B8A86]">{title}</h3>
      {children}
    </section>
  );
}

export function TvControls({ filters, places, focusedPlaceId, page }: TvControlsProps) {
  const { lang, setLang } = useAtrativosLang();
  const t = TV_I18N[lang].controls;
  const base = ATRATIVOS_I18N[lang];
  const typeName = useCallback(
    (type: string, form: 'singular' | 'plural') => ATRATIVOS_I18N[lang].placeType[type as PlaceType][form],
    [lang],
  );
  const regionName = (id: string) => regionShortLabel(id, TV_I18N[lang].otherRegions);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const go = useCallback(
    (next: URLSearchParams) => {
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const setFilters = useCallback(
    (patch: Partial<TvFilters>) => go(writeTvFilters({ ...filters, ...patch }, params)),
    [filters, go, params],
  );

  const focusPlace = useTvFocus();

  // Mostrar com atividade; esconder parado (nunca com o painel aberto).
  const poke = useCallback(() => {
    setVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), IDLE_HIDE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      poke();
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Escape') setOpen(false);
        return;
      }
      // Enter num alvo focado (linha, marcador, botão) é dele: abre o foco
      // daquele atrativo, nunca o painel. Só no vazio Enter abre Configurar.
      const onTarget =
        e.target instanceof HTMLElement && e.target !== document.body && e.target.tabIndex >= 0;
      if (e.key === 'Escape') {
        if (open) setOpen(false);
        else if (focusedPlaceId) focusPlace(null);
      } else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      else if ((e.key === 'c' || e.key === 'C' || (e.key === 'Enter' && !onTarget)) && !open) setOpen(true);
      else if (e.key === 'ArrowRight') page?.onNext();
      else if (e.key === 'ArrowLeft') page?.onPrev();
    };
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener('mousemove', poke);
    window.addEventListener('pointerdown', poke);
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      window.removeEventListener('mousemove', poke);
      window.removeEventListener('pointerdown', poke);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFs);
    };
    // toggleFullscreen é estável o bastante (só usa document).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poke, open, page, focusedPlaceId, focusPlace]);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(t.copyPrompt, window.location.href);
    }
  }

  const typeCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of places) m.set(p.type, (m.get(p.type) ?? 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [places]);

  const regionCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of places) {
      const r = placeRegion(p.id);
      m.set(r, (m.get(r) ?? 0) + 1);
    }
    return TV_REGION_IDS.filter((r) => m.has(r)).map((r) => [r, m.get(r) ?? 0] as const);
  }, [places]);

  const matches = useMemo(() => {
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = norm(query).trim();
    return places
      .filter((p) => !q || norm(p.name).includes(q) || norm(typeName(p.type, 'plural')).includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, atrativosLocale(lang)))
      .slice(0, 60);
  }, [places, query, lang, typeName]);

  const nActive = activeFilterCount(filters);
  const focusedName = places.find((p) => p.id === focusedPlaceId)?.name;
  const showDock = visible && !open;

  return (
    <>
      {/* Volta ao território: ação principal do foco, nunca some com a inatividade. */}
      {focusedPlaceId && !open && (
        <button
          type="button"
          onClick={() => focusPlace(null)}
          className="fixed bottom-[96px] left-6 z-[1200] inline-flex items-center gap-3 rounded-2xl bg-[#FFC83D] px-7 py-4 text-2xl font-bold text-[#14110A] shadow-lg shadow-black/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
          title={t.wholeTerritoryHint}
        >
          <ArrowLeft className="w-7 h-7" aria-hidden="true" />
          {t.wholeTerritory}
        </button>
      )}

      {/* Dock: aparece com atividade */}
      <div
        aria-hidden={!showDock}
        className={`fixed bottom-6 right-6 z-[1200] flex items-center gap-2 ${
          showDock ? 'visible opacity-100' : 'invisible opacity-0 pointer-events-none'
        }`}
      >
        {page && page.total > 1 && !open && (
          <div className="flex items-center rounded-xl bg-[#0B0B0C]/90 ring-1 ring-[#2C2E33] backdrop-blur">
            <button
              type="button"
              onClick={page.onPrev}
              className="p-3 text-[#D6D3CE] hover:text-[#FFC83D]"
              aria-label={t.previousPage}
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <span className="px-1 text-base font-semibold tabular-nums text-[#D6D3CE]">
              {page.current + 1}/{page.total}
            </span>
            <button
              type="button"
              onClick={page.onNext}
              className="p-3 text-[#D6D3CE] hover:text-[#FFC83D]"
              aria-label={t.nextPage}
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={toggleFullscreen}
          className="p-3.5 rounded-xl bg-[#0B0B0C]/90 ring-1 ring-[#2C2E33] text-[#D6D3CE] hover:text-[#FFC83D] backdrop-blur"
          aria-label={fullscreen ? t.exitFullscreen : t.fullscreen}
          title={t.fullscreenHint}
        >
          {fullscreen ? <Minimize className="w-6 h-6" /> : <Maximize className="w-6 h-6" />}
        </button>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#0B0B0C]/90 ring-2 ring-[#BDBAB4] text-[#F4F1EA] text-lg font-bold backdrop-blur hover:ring-[#FFC83D] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC83D]"
          aria-expanded={open}
          title={t.configureHint}
        >
          <SlidersHorizontal className="w-6 h-6" aria-hidden="true" />
          {t.configure}
          {nActive > 0 && (
            <span className="ml-1 rounded-md bg-[#FFC83D] text-[#14110A] px-2 py-0.5 text-sm tabular-nums">
              {nActive}
            </span>
          )}
        </button>
      </div>

      {/* Painel lateral */}
      {open && (
        <div className="fixed inset-0 z-[1100]" role="dialog" aria-modal="true" aria-label={t.dialog}>
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label={t.close}
            onClick={() => setOpen(false)}
          />
          <aside className="absolute top-0 right-0 h-full w-[560px] max-w-full bg-[#0F1012] ring-1 ring-[#2C2E33] shadow-2xl flex flex-col text-[#ECEAE6]">
            <header className="flex items-center justify-between px-7 py-5 border-b border-[#24262B]">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFC83D]">{t.display}</p>
                <h2 className="text-2xl font-bold">{t.title}</h2>
                <p className="mt-1 text-base text-[#A3A19C]">
                  {t.lead}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg text-[#A3A19C] hover:text-white"
                aria-label={t.close}
              >
                <X className="w-7 h-7" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-7">
              <Section title={t.language}>
                <div className="flex flex-wrap gap-2">
                  {ATRATIVOS_LANGS.map((option) => (
                    <Chip key={option} active={option === lang} onClick={() => setLang(option)}>
                      {base.common.languageNames[option]}
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title={t.whatToShow}>
                <div className="grid grid-cols-2 gap-2">
                  <Chip active={!focusedPlaceId} onClick={() => focusPlace(null)}>
                    {t.territory}
                  </Chip>
                  <Chip active={Boolean(focusedPlaceId)} onClick={() => searchRef.current?.focus()}>
                    {focusedName ? interpolate(t.focused, { name: focusedName }) : t.oneAttraction}
                  </Chip>
                </div>
                <label className="relative block">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-[#8B8A86]" aria-hidden="true" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label={t.search}
                    placeholder={t.search}
                    className="w-full rounded-lg bg-[#17181B] ring-1 ring-[#2C2E33] focus:ring-[#FFC83D] outline-none pl-11 pr-3 py-3 text-base placeholder:text-[#8B8A86]"
                  />
                </label>
                <ul className="max-h-64 overflow-y-auto rounded-lg ring-1 ring-[#24262B] divide-y divide-[#1E2024]">
                  {matches.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          focusPlace(p.id);
                          setOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[#17181B] ${
                          p.id === focusedPlaceId ? 'bg-[#2A2410] text-[#FFC83D]' : ''
                        }`}
                      >
                        <span className="font-semibold truncate">{p.name}</span>
                        <span className="text-sm text-[#8B8A86] shrink-0">
                          {typeName(p.type, 'singular')}
                        </span>
                      </button>
                    </li>
                  ))}
                  {matches.length === 0 && (
                    <li className="px-4 py-3 text-[#8B8A86]">{t.noMatch}</li>
                  )}
                </ul>
              </Section>

              <Section title={t.placeType}>
                <div className="flex flex-wrap gap-2">
                  {typeCounts.map(([type, n]) => (
                    <Chip
                      key={type}
                      active={filters.tipos.includes(type)}
                      onClick={() => setFilters({ tipos: toggle(filters.tipos, type) })}
                    >
                      {typeName(type, 'plural')} <span className="opacity-60 tabular-nums">{n}</span>
                    </Chip>
                  ))}
                </div>
                {filters.tipos.length === 0 && (
                  <p className="text-sm text-[#8B8A86]">
                    {t.noTypeNote}
                  </p>
                )}
              </Section>

              <Section title={t.municipality}>
                <div className="flex flex-wrap gap-2">
                  {regionCounts.map(([r, n]) => (
                    <Chip
                      key={r}
                      active={filters.regioes.includes(r)}
                      onClick={() => setFilters({ regioes: toggle(filters.regioes, r) })}
                    >
                      {regionName(r)} <span className="opacity-60 tabular-nums">{n}</span>
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title={t.statusNow}>
                <div className="flex flex-wrap gap-2">
                  {LEVEL_OPTIONS.map((l) => (
                    <Chip
                      key={l.id}
                      active={filters.situacoes.includes(l.id)}
                      onClick={() => setFilters({ situacoes: toggle(filters.situacoes, l.id) })}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${l.dot}`} aria-hidden="true" />
                      {base.situation[l.status]}
                    </Chip>
                  ))}
                  <Chip
                    active={filters.soMovimento}
                    onClick={() => setFilters({ soMovimento: !filters.soMovimento })}
                  >
                    {t.onlyWithPeople}
                  </Chip>
                </div>
              </Section>

              <Section title={t.order}>
                <div className="flex flex-wrap gap-2">
                  {SORT_OPTIONS.map((s) => (
                    <Chip key={s.id} active={filters.ordem === s.id} onClick={() => setFilters({ ordem: s.id })}>
                      {t[s.label]}
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title={t.scenes}>
                <div className="flex flex-wrap gap-2">
                  {TV_SCENES.map((c) => (
                    <Chip
                      key={c}
                      active={filters.cenas.includes(c)}
                      onClick={() => {
                        const nextScenes = toggle(filters.cenas, c);
                        // Nunca deixa o telão sem cena.
                        if (nextScenes.length > 0) setFilters({ cenas: nextScenes });
                      }}
                    >
                      {TV_I18N[lang].scenes[c]}
                    </Chip>
                  ))}
                </div>
                <p className="text-sm text-[#8B8A86]">
                  {t.scenesNote}
                </p>
              </Section>

              <Section title={t.layout}>
                <div className="flex flex-wrap gap-2">
                  <Chip
                    active={filters.layout === 'quadro-mapa'}
                    onClick={() => setFilters({ layout: 'quadro-mapa' })}
                  >
                    {t.boardMap}
                  </Chip>
                  <Chip active={filters.layout === 'quadro'} onClick={() => setFilters({ layout: 'quadro' })}>
                    {t.boardOnly}
                  </Chip>
                </div>
                <div className="flex flex-wrap gap-2">
                  {TV_RITMOS.map((s) => (
                    <Chip key={s} active={filters.ritmo === s} onClick={() => setFilters({ ritmo: s })}>
                      {interpolate(t.pace, { seconds: s })}
                    </Chip>
                  ))}
                </div>
              </Section>
            </div>

            <footer className="px-7 py-5 border-t border-[#24262B] grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FFC83D] text-[#14110A] font-bold py-3"
              >
                {copied ? <Check className="w-5 h-5" /> : <Link2 className="w-5 h-5" />}
                {copied ? t.copied : t.copy}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = writeTvFilters(DEFAULT_TV_FILTERS, params);
                  next.delete('place');
                  go(next);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg ring-1 ring-[#2C2E33] text-[#D6D3CE] font-semibold py-3 hover:ring-[#FFC83D]/60"
              >
                <RotateCcw className="w-5 h-5" />
                {t.reset}
              </button>
              <p className="col-span-2 text-sm text-[#8B8A86]">
                {t.footer}
              </p>
            </footer>
          </aside>
        </div>
      )}
    </>
  );
}
