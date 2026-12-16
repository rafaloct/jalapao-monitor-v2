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
import { PLACE_TYPE_CONFIG, type PlaceType } from '@/lib/types';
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

const LEVEL_OPTIONS: { id: TvLevel; label: string; dot: string }[] = [
  { id: 'ok', label: 'Livre', dot: 'bg-[#34D399]' },
  { id: 'warn', label: 'Movimentado', dot: 'bg-[#FFC83D]' },
  { id: 'critical', label: 'Lotado', dot: 'bg-[#FF5A4E]' },
];

const SORT_OPTIONS: { id: TvSort; label: string }[] = [
  { id: 'situacao', label: 'Situação (lotados primeiro)' },
  { id: 'pessoas', label: 'Mais pessoas agora' },
  { id: 'nome', label: 'Nome (A–Z)' },
];

function typeLabel(t: string): string {
  return PLACE_TYPE_CONFIG[t as PlaceType]?.label ?? t;
}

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
      window.prompt('Copie o link desta configuração:', window.location.href);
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
      .filter((p) => !q || norm(p.name).includes(q) || norm(typeLabel(p.type)).includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .slice(0, 60);
  }, [places, query]);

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
          title="Ver território inteiro (Esc)"
        >
          <ArrowLeft className="w-7 h-7" aria-hidden="true" />
          Ver território inteiro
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
              aria-label="Página anterior"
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
              aria-label="Próxima página"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={toggleFullscreen}
          className="p-3.5 rounded-xl bg-[#0B0B0C]/90 ring-1 ring-[#2C2E33] text-[#D6D3CE] hover:text-[#FFC83D] backdrop-blur"
          aria-label={fullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          title="Tela cheia (F)"
        >
          {fullscreen ? <Minimize className="w-6 h-6" /> : <Maximize className="w-6 h-6" />}
        </button>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#0B0B0C]/90 ring-2 ring-[#BDBAB4] text-[#F4F1EA] text-lg font-bold backdrop-blur hover:ring-[#FFC83D] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC83D]"
          aria-expanded={open}
          title="Configurar (C)"
        >
          <SlidersHorizontal className="w-6 h-6" aria-hidden="true" />
          Configurar
          {nActive > 0 && (
            <span className="ml-1 rounded-md bg-[#FFC83D] text-[#14110A] px-2 py-0.5 text-sm tabular-nums">
              {nActive}
            </span>
          )}
        </button>
      </div>

      {/* Painel lateral */}
      {open && (
        <div className="fixed inset-0 z-[1100]" role="dialog" aria-modal="true" aria-label="Configurar telão">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Fechar"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute top-0 right-0 h-full w-[560px] max-w-full bg-[#0F1012] ring-1 ring-[#2C2E33] shadow-2xl flex flex-col text-[#ECEAE6]">
            <header className="flex items-center justify-between px-7 py-5 border-b border-[#24262B]">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFC83D]">Telão</p>
                <h2 className="text-2xl font-bold">Configurar exibição</h2>
                <p className="mt-1 text-base text-[#A3A19C]">
                  Para a instalação da TV. Para ver um atrativo, basta tocar nele no mapa ou no quadro.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg text-[#A3A19C] hover:text-white"
                aria-label="Fechar"
              >
                <X className="w-7 h-7" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto px-7 py-6 space-y-7">
              <Section title="O que mostrar">
                <div className="grid grid-cols-2 gap-2">
                  <Chip active={!focusedPlaceId} onClick={() => focusPlace(null)}>
                    Território inteiro
                  </Chip>
                  <Chip active={Boolean(focusedPlaceId)} onClick={() => searchRef.current?.focus()}>
                    {focusedName ? `Atrativo: ${focusedName}` : 'Um atrativo específico'}
                  </Chip>
                </div>
                <label className="relative block">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-[#8B8A86]" aria-hidden="true" />
                  <input
                    ref={searchRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar atrativo pelo nome ou tipo…"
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
                          {PLACE_TYPE_CONFIG[p.type as PlaceType]?.singular ?? p.type}
                        </span>
                      </button>
                    </li>
                  ))}
                  {matches.length === 0 && (
                    <li className="px-4 py-3 text-[#8B8A86]">Nenhum atrativo encontrado.</li>
                  )}
                </ul>
              </Section>

              <Section title="Tipo de local">
                <div className="flex flex-wrap gap-2">
                  {typeCounts.map(([t, n]) => (
                    <Chip
                      key={t}
                      active={filters.tipos.includes(t)}
                      onClick={() => setFilters({ tipos: toggle(filters.tipos, t) })}
                    >
                      {typeLabel(t)} <span className="opacity-60 tabular-nums">{n}</span>
                    </Chip>
                  ))}
                </div>
                {filters.tipos.length === 0 && (
                  <p className="text-sm text-[#8B8A86]">
                    Sem tipo marcado: atrativos de visita e qualquer local com movimento agora.
                  </p>
                )}
              </Section>

              <Section title="Município">
                <div className="flex flex-wrap gap-2">
                  {regionCounts.map(([r, n]) => (
                    <Chip
                      key={r}
                      active={filters.regioes.includes(r)}
                      onClick={() => setFilters({ regioes: toggle(filters.regioes, r) })}
                    >
                      {regionShortLabel(r)} <span className="opacity-60 tabular-nums">{n}</span>
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Situação agora">
                <div className="flex flex-wrap gap-2">
                  {LEVEL_OPTIONS.map((l) => (
                    <Chip
                      key={l.id}
                      active={filters.situacoes.includes(l.id)}
                      onClick={() => setFilters({ situacoes: toggle(filters.situacoes, l.id) })}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${l.dot}`} aria-hidden="true" />
                      {l.label}
                    </Chip>
                  ))}
                  <Chip
                    active={filters.soMovimento}
                    onClick={() => setFilters({ soMovimento: !filters.soMovimento })}
                  >
                    Só com gente agora
                  </Chip>
                </div>
              </Section>

              <Section title="Ordem">
                <div className="flex flex-wrap gap-2">
                  {SORT_OPTIONS.map((s) => (
                    <Chip key={s.id} active={filters.ordem === s.id} onClick={() => setFilters({ ordem: s.id })}>
                      {s.label}
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Cenas que alternam">
                <div className="flex flex-wrap gap-2">
                  {TV_SCENES.map((c) => (
                    <Chip
                      key={c.id}
                      active={filters.cenas.includes(c.id)}
                      onClick={() => {
                        const nextScenes = toggle(filters.cenas, c.id);
                        // Nunca deixa o telão sem cena.
                        if (nextScenes.length > 0) setFilters({ cenas: nextScenes });
                      }}
                    >
                      {c.label}
                    </Chip>
                  ))}
                </div>
                <p className="text-sm text-[#8B8A86]">
                  O quadro passa por todas as páginas; cada outra cena fica 18 s. Filtros valem para todas.
                </p>
              </Section>

              <Section title="Layout e ritmo">
                <div className="flex flex-wrap gap-2">
                  <Chip
                    active={filters.layout === 'quadro-mapa'}
                    onClick={() => setFilters({ layout: 'quadro-mapa' })}
                  >
                    Quadro + mapa
                  </Chip>
                  <Chip active={filters.layout === 'quadro'} onClick={() => setFilters({ layout: 'quadro' })}>
                    Só o quadro
                  </Chip>
                </div>
                <div className="flex flex-wrap gap-2">
                  {TV_RITMOS.map((s) => (
                    <Chip key={s} active={filters.ritmo === s} onClick={() => setFilters({ ritmo: s })}>
                      Troca a cada {s}s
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
                {copied ? 'Link copiado' : 'Copiar link desta tela'}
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
                Voltar ao padrão
              </button>
              <p className="col-span-2 text-sm text-[#8B8A86]">
                Salve o link como página inicial do navegador da TV. Atalhos: F tela cheia · C configurar · ← → páginas.
              </p>
            </footer>
          </aside>
        </div>
      )}
    </>
  );
}
