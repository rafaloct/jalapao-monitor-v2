import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  FileCode2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { AUTH_COOKIE } from '@/lib/auth';
import { painelAccess } from '@/lib/painel-access';
import { lerFontesPainel, type FontePainelResumo, type FrescorStatus } from '@/lib/mapa-fontes-painel';
import { fmtDateBRT, fmtTimeBRT } from '@/lib/tz';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fontes do mapa · Painel · Jalapão Monitor',
  description: 'Situação, frescor/TTL, contagens e re-sincronização das fontes geoespaciais do Hub (uso restrito à gestão).',
  robots: { index: false, follow: false },
};

type BadgeTone = 'ok' | 'warn' | 'info' | 'danger' | 'neutral';

function Badge({ tone, children }: { tone: BadgeTone; children: React.ReactNode }) {
  const cls: Record<BadgeTone, string> = {
    ok: 'bg-jalapao-okBg text-jalapao-ok',
    warn: 'bg-jalapao-warnBg text-jalapao-warn',
    info: 'bg-jalapao-infoBg text-jalapao-info',
    danger: 'bg-jalapao-dangerBg text-jalapao-danger',
    neutral: 'bg-jalapao-terra text-jalapao-textMuted',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${cls[tone]}`}>
      {children}
    </span>
  );
}

function formatIsoBRT(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${fmtDateBRT(d)} ${fmtTimeBRT(d)} BRT`;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatTtl(ttlHoras: number | null, origem: 'manifesto' | 'politica' | null): string {
  if (ttlHoras === null) return '—';
  const base = ttlHoras >= 48 && ttlHoras % 24 === 0 ? `${ttlHoras}h (${ttlHoras / 24}d)` : `${ttlHoras}h`;
  return origem === 'politica' ? `${base} (política)` : `${base} (manifesto)`;
}

function frescorBadge(status: FrescorStatus): { tone: BadgeTone; label: string } {
  if (status === 'vigente') return { tone: 'ok', label: 'Vigente' };
  if (status === 'expirado') return { tone: 'danger', label: 'Expirado' };
  return { tone: 'warn', label: 'Sem manifesto' };
}

function estadoBadge(estado: FontePainelResumo['fonte']['estado']): { tone: BadgeTone; label: string } {
  if (estado === 'ativa') return { tone: 'ok', label: 'Ativa' };
  if (estado === 'preview') return { tone: 'info', label: 'Preview' };
  return { tone: 'neutral', label: 'Planejada' };
}

function FonteCard({ item }: { item: FontePainelResumo }) {
  const frescor = frescorBadge(item.frescor.status);
  const estado = estadoBadge(item.fonte.estado);

  return (
    <article className="panel flex flex-col justify-between gap-4 p-5" aria-labelledby={`fonte-${item.fonte.id}`}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-textMuted">
              {item.fonte.orgao}
            </p>
            <h2 id={`fonte-${item.fonte.id}`} className="font-display text-lg font-bold text-jalapao-text">
              {item.fonte.rotulo}
            </h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={estado.tone}>{estado.label}</Badge>
            <Badge tone={frescor.tone}>
              {item.frescor.status === 'vigente' ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {frescor.label}
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {item.fonte.sensivel ? (
            <Badge tone="warn">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Sensível · só gestão
            </Badge>
          ) : (
            <Badge tone="neutral">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Pública (não sensível)
            </Badge>
          )}
          <Badge tone="neutral">
            Camada {item.fonte.ligadaPorPadrao ? 'ligada' : 'desligada'} por padrão
          </Badge>
        </div>

        <div className="rounded-xl border border-jalapao-border bg-jalapao-terraSoft p-3.5 space-y-2">
          <p className="font-display text-base font-bold text-jalapao-text">{item.contagens.principal}</p>

          {item.contagens.detalhes.length > 0 && (
            <ul className="space-y-1 text-sm text-jalapao-textMuted">
              {item.contagens.detalhes.map((linha) => (
                <li key={linha}>{linha}</li>
              ))}
            </ul>
          )}

          {item.contagens.ucs && item.contagens.ucs.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-jalapao-text space-y-0.5 pt-1">
              {item.contagens.ucs.map((uc) => (
                <li key={uc}>{uc}</li>
              ))}
            </ul>
          )}

          {item.contagens.porMunicipio && item.contagens.porMunicipio.length > 0 && (
            <div className="pt-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-textMuted mb-1.5">
                Agregado por município (recorte Jalapão)
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {item.contagens.porMunicipio.map((m) => (
                  <li
                    key={m.ibge}
                    className="rounded-lg border border-jalapao-border bg-jalapao-surface px-2.5 py-1.5 text-xs"
                  >
                    <span className="block text-jalapao-textMuted truncate">{m.nome}</span>
                    <span className="font-display text-sm font-bold text-jalapao-text">{m.valor}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {item.contagens.telemetriaResumo && (
            <div className="rounded-lg border border-jalapao-border bg-jalapao-surface p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-jalapao-text">
                  Telemetria ANA (HidroWebService · somente servidor autenticado)
                </p>
                <Badge tone={frescorBadge(item.contagens.telemetriaResumo.frescor.status).tone}>
                  {frescorBadge(item.contagens.telemetriaResumo.frescor.status).label} · TTL{' '}
                  {formatTtl(
                    item.contagens.telemetriaResumo.frescor.ttlHoras,
                    item.contagens.telemetriaResumo.frescor.ttlOrigem,
                  )}
                </Badge>
              </div>
              <p className="text-jalapao-textMuted">
                <strong className="text-jalapao-text">
                  {item.contagens.telemetriaResumo.estacoesComDados}/
                  {item.contagens.telemetriaResumo.estacoesConsultadas}
                </strong>{' '}
                estações telemétricas com dados recentes
                {item.contagens.telemetriaResumo.janelaHoras
                  ? ` (janela ${item.contagens.telemetriaResumo.janelaHoras}h)`
                  : ''}
                {' · '}última medição:{' '}
                <span className="text-jalapao-text">
                  {formatIsoBRT(item.contagens.telemetriaResumo.ultimaMedicaoUtc)}
                </span>
              </p>
              {item.contagens.telemetriaResumo.porMunicipio.length > 0 && (
                <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {item.contagens.telemetriaResumo.porMunicipio.map((m) => (
                    <li
                      key={m.ibge}
                      className="rounded-md border border-jalapao-border bg-jalapao-terraSoft px-2 py-1.5"
                    >
                      <span className="block text-jalapao-textMuted truncate">{m.nome}</span>
                      <span className="block font-semibold text-jalapao-text">
                        {m.estacoesComDados}/{m.estacoesConsultadas} est. · chuva 24h:{' '}
                        {m.chuvaMax24hMm !== null ? `${m.chuvaMax24hMm} mm` : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-jalapao-textMuted font-mono">
                {item.contagens.telemetriaResumo.arquivoServidor} · sha256{' '}
                {item.contagens.telemetriaResumo.sha256Curto ?? '—'} (
                {formatBytes(item.contagens.telemetriaResumo.bytes)})
              </p>
            </div>
          )}

          {item.contagens.telemetriaIndisponivel && !item.contagens.telemetriaResumo && (
            <p className="rounded-lg bg-jalapao-warnBg px-3 py-2 text-xs text-jalapao-warn">
              <strong>Telemetria indisponível:</strong> {item.contagens.telemetriaIndisponivel}
            </p>
          )}

          {item.contagens.nota && (
            <p className="text-xs text-jalapao-textMuted">{item.contagens.nota}</p>
          )}
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
          <div>
            <dt className="font-semibold text-jalapao-textMuted">Arquivo local</dt>
            <dd className="mt-0.5 font-mono text-jalapao-text break-all">
              {item.fonte.arquivoLocal ?? '—'}{' '}
              <span className="text-jalapao-textMuted">({formatBytes(item.bytes)})</span>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-jalapao-textMuted">SHA-256 curto</dt>
            <dd className="mt-0.5 font-mono text-jalapao-text" title={item.sha256 ?? undefined}>
              {item.sha256Curto ?? '—'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-jalapao-textMuted">Gerado em</dt>
            <dd className="mt-0.5 text-jalapao-text" title={item.frescor.geradoEm ?? undefined}>
              {formatIsoBRT(item.frescor.geradoEm)}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-jalapao-textMuted">Válido até · TTL</dt>
            <dd className="mt-0.5 text-jalapao-text" title={item.frescor.validoAte ?? undefined}>
              {formatIsoBRT(item.frescor.validoAte)} · {formatTtl(item.frescor.ttlHoras, item.frescor.ttlOrigem)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="border-t border-jalapao-border pt-3 space-y-1.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-jalapao-text">
          <RefreshCw className="h-3.5 w-3.5 text-jalapao-primaryDeep" aria-hidden="true" />
          Como re-sincronizar (workflow <code className="font-mono">captacao-mapa</code> ·{' '}
          <code className="font-mono">fonte={item.workflowFonte}</code>)
        </p>
        <code className="block rounded-lg bg-jalapao-terra px-3 py-2 font-mono text-xs text-jalapao-text overflow-x-auto">
          {item.comandoRessinc}
        </code>
        <p className="text-[11px] text-jalapao-textMuted">
          Manifesto: <span className="font-mono">{item.manifestoArquivo}</span> · {item.fonte.licenca}
        </p>
      </div>
    </article>
  );
}

export default function PainelFontesPage() {
  // Defesa em profundidade: o middleware protege /painel/:path*, e aqui
  // confirmamos o cookie/papel de gestão antes de ler os manifestos sensíveis.
  const rawCookie = cookies().get(AUTH_COOKIE)?.value;
  const access = painelAccess(rawCookie, Math.floor(Date.now() / 1000));
  if (access.kind !== 'ok') {
    redirect(`/login?next=${encodeURIComponent('/painel/fontes')}${access.kind === 'papel' ? '&motivo=papel' : ''}`);
  }

  const snapshot = lerFontesPainel();
  const avaliadoDate = new Date(snapshot.avaliadoEm);

  return (
    <div className="min-h-screen bg-jalapao-ground text-jalapao-text">
      <header className="border-b border-jalapao-border bg-jalapao-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a
            href="/painel"
            className="inline-flex min-h-[44px] items-center font-display text-lg font-bold text-jalapao-primaryDeep hover:underline"
          >
            ← Painel
          </a>
          <h1 className="font-display text-xl font-bold text-jalapao-text">Fontes do mapa</h1>
          <span className="text-sm text-jalapao-textMuted">
            gestão · avaliado em {fmtDateBRT(avaliadoDate)} {fmtTimeBRT(avaliadoDate)} BRT
          </span>
        </div>
      </header>

      <main id="conteudo-principal" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <section aria-label="Resumo das fontes" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="panel p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-jalapao-textMuted">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Fontes registradas
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-jalapao-text">{snapshot.totais.total}</p>
            <p className="text-xs text-jalapao-textMuted">
              {snapshot.totais.publicas} públicas · {snapshot.totais.sensiveis} restritas à gestão
            </p>
          </div>
          <div className="panel p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-jalapao-ok">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Vigentes
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-jalapao-ok">{snapshot.totais.vigentes}</p>
            <p className="text-xs text-jalapao-textMuted">dentro da janela de TTL</p>
          </div>
          <div className="panel p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-jalapao-danger">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Expiradas
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-jalapao-danger">{snapshot.totais.expiradas}</p>
            <p className="text-xs text-jalapao-textMuted">re-sincronizar via workflow</p>
          </div>
          <div className="panel p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-jalapao-textMuted">
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              Padrão no mapa
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-jalapao-text">Desligadas</p>
            <p className="text-xs text-jalapao-textMuted">nenhuma API externa ao abrir</p>
          </div>
        </section>

        <section
          aria-label="Política de sensibilidade e uso"
          className="rounded-xl border border-jalapao-border bg-jalapao-surface px-4 py-3 text-sm text-jalapao-textMuted"
        >
          <p>
            <strong className="text-jalapao-text">Restrição de superfície:</strong> este painel é exclusivo da área de
            gestão autenticada (<code className="font-mono text-xs">/painel/fontes</code>). Fontes marcadas como{' '}
            <strong className="text-jalapao-warn">Sensível · só gestão</strong> (INPE e ANA) nunca são expostas na tela
            pública. INPE exibe somente agregado municipal/diário (sem pontos precisos ou FRP) e ANA exibe somente
            inventário de estações (sem telemetria inventada).
          </p>
        </section>

        <section aria-label="Catálogo de fontes geoespaciais" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {snapshot.fontes.map((item) => (
            <FonteCard key={item.fonte.id} item={item} />
          ))}
        </section>

        <footer className="border-t border-jalapao-border pt-4 text-xs text-jalapao-textMuted">
          Timestamps armazenados em UTC nos manifestos de <code className="font-mono">hub/public/geo/</code> e exibidos
          em horário de Brasília (America/Sao_Paulo, BRT). A re-sincronização ocorre exclusivamente via GitHub Actions (
          <code className="font-mono">.github/workflows/captacao-mapa.yml</code>) com validação e abertura de PR.
        </footer>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </div>
  );
}
