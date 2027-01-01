'use client';

import { useCallback, useEffect, useState } from 'react';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { fmtDateBRT, fmtTimeBRT } from '@/lib/tz';

type Status = 'recebida' | 'aprovada' | 'oculta' | 'recusada';

interface Item {
  id: string;
  placeName: string;
  source: string;
  status: Status;
  thumbUrl: string;
  fullUrl: string;
  caption: string;
  capturedAt: string | null;
  receivedAt: string;
  distanceM: number | null;
  reports: number;
  rejectReason: string | null;
  checks: Record<string, unknown>;
}

const TABS: { key: Status; label: string }[] = [
  { key: 'recebida', label: 'Fila' },
  { key: 'oculta', label: 'Denunciadas' },
  { key: 'aprovada', label: 'Aprovadas' },
  { key: 'recusada', label: 'Recusadas' },
];

const SOURCE: Record<string, string> = { visitante: 'Visitante · sem login', colaborador: 'Guia colaborador', posto: 'Equipe do local' };
const REASONS: Record<string, string> = {
  impropria: 'Conteúdo impróprio',
  print_texto: 'Print / muito texto',
  repetida: 'Repetida',
  antiga: 'Antiga',
  fora_do_local: 'Não é deste local',
  baixa_qualidade: 'Baixa qualidade',
  outra: 'Outro motivo',
};
const ERRORS: Record<string, string> = {
  precisa_reanalisar: 'Sem análise automática (rostos ainda não desfocados). Use “Reanalisar” antes de aprovar.',
  vision_desligado: 'Análise automática não configurada no servidor.',
  vision_indisponivel: 'Análise automática fora do ar. Tente de novo.',
  sem_permissao: 'Sua conta não pode moderar este local.',
  capa_sem_permissao: 'Aprovada, mas sua conta não pode trocar a capa do local.',
  reautenticacao: 'Sessão antiga para moderar: saia e entre de novo para confirmar sua identidade.',
};

function Badge({ tone, children }: { tone: 'ok' | 'warn' | 'info' | 'danger' | 'neutral'; children: React.ReactNode }) {
  const cls = {
    ok: 'bg-jalapao-okBg text-jalapao-ok',
    warn: 'bg-jalapao-warnBg text-jalapao-warn',
    info: 'bg-jalapao-infoBg text-jalapao-info',
    danger: 'bg-jalapao-dangerBg text-jalapao-danger',
    neutral: 'bg-jalapao-terra text-jalapao-textMuted',
  }[tone];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{children}</span>;
}

function analyzed(it: Item): boolean {
  return (it.checks as { vision?: string }).vision === 'ok';
}

function checkBadges(it: Item) {
  const c = it.checks as {
    vision?: string;
    flag_safe?: boolean | null;
    faces_blurred?: number | null;
    text_ratio?: number | null;
    age_h?: number | null;
    sem_localizacao?: boolean;
    coordenada_aproximada?: boolean;
  };
  const out: [Parameters<typeof Badge>[0]['tone'], string][] = [];
  if (c.vision !== 'ok') out.push(['danger', 'Sem análise automática']);
  else {
    out.push(c.flag_safe ? ['warn', 'Conteúdo: olhar com atenção'] : ['ok', 'Conteúdo ok']);
    out.push([c.faces_blurred ? 'info' : 'ok', c.faces_blurred ? `${c.faces_blurred} rosto(s) desfocado(s)` : 'Sem rostos']);
    if ((c.text_ratio ?? 0) > 0.05) out.push(['warn', 'Tem texto na imagem']);
  }
  if (it.distanceM !== null) out.push(['ok', `${it.distanceM} m do atrativo`]);
  if (c.sem_localizacao) out.push(['warn', 'Sem localização']);
  if (c.coordenada_aproximada) out.push(['warn', 'Coordenada do local é aproximada']);
  if (c.age_h != null) out.push(['neutral', `Tirada há ${c.age_h} h`]);
  if (it.reports > 0) out.push(['danger', `${it.reports} denúncia(s)`]);
  return out;
}

export default function ContribuicoesPage() {
  const [tab, setTab] = useState<Status>('recebida');
  const [items, setItems] = useState<Item[]>([]);
  const [counts, setCounts] = useState<Record<Status, number> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/painel/contribuicoes?status=${tab}`, { cache: 'no-store' });
    if (res.status === 401) {
      window.location.href = '/login?next=/painel/contribuicoes';
      return;
    }
    if (!res.ok) {
      setError('Não foi possível carregar a fila.');
      return;
    }
    const body = (await res.json()) as { items: Item[]; counts: Record<Status, number> };
    setItems(body.items);
    setCounts(body.counts);
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(id: string, action: 'aprovar' | 'recusar' | 'capa' | 'reanalisar') {
    setBusy(id);
    setError(null);
    const res = await fetch('/api/painel/contribuicoes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action, reason: action === 'recusar' ? reason[id] ?? 'outra' : null }),
    });
    setBusy(null);
    if (!res.ok) {
      const b = (await res.json().catch(() => ({}))) as { code?: string };
      setError(ERRORS[b.code ?? ''] ?? 'Não foi possível concluir.');
    }
    await load();
  }

  return (
    <div className="min-h-screen bg-jalapao-ground text-jalapao-text">
      <header className="border-b border-jalapao-border bg-jalapao-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a href="/painel" className="font-display text-lg font-bold text-jalapao-primaryDeep">
            ← Painel
          </a>
          <h1 className="font-display text-xl font-bold">Contribuições</h1>
          <span className="text-sm text-jalapao-textMuted">fotos enviadas por visitantes</span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap gap-2" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`min-h-[40px] rounded-full px-4 text-sm font-semibold ${tab === t.key ? 'bg-jalapao-primaryDeep text-white' : 'bg-jalapao-terra text-jalapao-textMuted'}`}
            >
              {t.label} {counts ? `(${counts[t.key]})` : ''}
            </button>
          ))}
        </div>
        <p className="text-sm text-jalapao-textMuted">
          Fotos de visitantes só aparecem no site depois de aprovadas aqui. Rostos já chegam desfocados quando a análise automática
          rodou. Gestores moderam só o próprio local; a coordenação modera todos.
        </p>
        {error && <p className="rounded-xl bg-jalapao-dangerBg p-3 text-sm text-jalapao-danger">{error}</p>}
        {items.length === 0 && !error && <p className="text-jalapao-textMuted">Nada aqui.</p>}

        <ul className="space-y-4">
          {items.map((it) => (
            <li key={it.id} className="flex flex-col gap-4 rounded-2xl border border-jalapao-border bg-jalapao-surface p-4 sm:flex-row">
              <a href={it.fullUrl} target="_blank" rel="noopener" className="block shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element -- arquivo do PocketBase */}
                <img src={it.thumbUrl} alt="" className="h-48 w-full rounded-xl object-cover sm:w-40" />
              </a>
              <div className="min-w-0 flex-1 space-y-2">
                <p className="font-display text-lg font-semibold">{it.placeName}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="neutral">{SOURCE[it.source] ?? it.source}</Badge>
                  <Badge tone="neutral">
                    Recebida {fmtDateBRT(new Date(it.receivedAt))} {fmtTimeBRT(new Date(it.receivedAt))}
                  </Badge>
                  {it.rejectReason && <Badge tone="danger">{REASONS[it.rejectReason] ?? it.rejectReason}</Badge>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {checkBadges(it).map(([tone, label]) => (
                    <Badge key={label} tone={tone}>
                      {label}
                    </Badge>
                  ))}
                </div>
                <p className="text-sm text-jalapao-textMuted">{it.caption ? `Legenda: “${it.caption}”` : 'Sem legenda'}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {analyzed(it) && it.status !== 'aprovada' && (
                    <button disabled={busy === it.id} onClick={() => act(it.id, 'aprovar')} className="min-h-[44px] rounded-xl bg-jalapao-ok px-4 font-semibold text-white disabled:opacity-50">
                      Aprovar
                    </button>
                  )}
                  {analyzed(it) && (
                  <button disabled={busy === it.id} onClick={() => act(it.id, 'capa')} className="min-h-[44px] rounded-xl border-2 border-jalapao-primaryDeep px-4 font-semibold text-jalapao-primaryDeep disabled:opacity-50">
                    Usar como capa
                  </button>
                  )}
                  {it.status !== 'recusada' && (
                    <span className="inline-flex items-center gap-1">
                      <select
                        aria-label="Motivo da recusa"
                        value={reason[it.id] ?? 'outra'}
                        onChange={(e) => setReason({ ...reason, [it.id]: e.target.value })}
                        className="min-h-[44px] rounded-xl border border-jalapao-border bg-jalapao-surface px-2 text-sm"
                      >
                        {Object.entries(REASONS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <button disabled={busy === it.id} onClick={() => act(it.id, 'recusar')} className="min-h-[44px] rounded-xl bg-jalapao-danger px-4 font-semibold text-white disabled:opacity-50">
                        Recusar
                      </button>
                    </span>
                  )}
                  {!analyzed(it) && (
                    <button disabled={busy === it.id} onClick={() => act(it.id, 'reanalisar')} className="min-h-[44px] rounded-xl bg-jalapao-terra px-4 font-semibold text-jalapao-primaryDeep disabled:opacity-50">
                      Reanalisar
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </div>
  );
}
