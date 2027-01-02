import { climaProvavel, loadClimaSnapshot } from '@/lib/clima-data';
import {
  avisosDeLeituraAnterior,
  avisosDoMunicipio,
  previsaoDoMunicipio,
  type AvisoInmet,
  type ClimaSnapshot,
  type DiaClima,
  type PrevisaoMunicipio,
} from '@/lib/clima';
import { conditionLabel, inmetAlertText, snapshotAge } from '@/lib/clima-i18n';
import { ATRATIVOS_I18N, atrativosLocale, formatDayMonth, interpolate, type AtrativosLang } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { FetchedAgo } from './NaHoraDoAparelho';

// Clima do viajante (#503): CPTEC/INPE + avisos INMET, por município.
// Sem mm/probabilidade (a fonte não fornece), sem inferência de estrada.

function Avisos({ avisos, lang }: { avisos: AvisoInmet[]; lang: AtrativosLang }) {
  if (avisos.length === 0) return null;
  const t = ATRATIVOS_I18N[lang].weather;
  return (
    <ul className="space-y-2">
      {avisos.map((aviso) => {
        const text = inmetAlertText(aviso, lang);
        return (
          <li
            key={aviso.id}
            className="rounded-xl border-2 border-jalapao-primary bg-jalapao-terra p-3 text-sm text-jalapao-text"
            role="alert"
          >
            <p className="font-bold">{text.line}</p>
            {text.risk && <p className="mt-1">{text.risk}</p>}
            {text.original && (
              <p className="mt-1">
                {t.originalText} <span lang="pt-BR">{text.original}</span>
              </p>
            )}
            <p className="mt-1 text-jalapao-textMuted">
              {t.source} ·{' '}
              <a
                className="font-semibold underline"
                href="https://avisos.inmet.gov.br/"
                target="_blank"
                rel="noreferrer"
              >
                avisos.inmet.gov.br
              </a>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function uvLabel(uv: number, lang: AtrativosLang): string {
  return interpolate(ATRATIVOS_I18N[lang].weather.uv, {
    value: new Intl.NumberFormat(atrativosLocale(lang)).format(uv),
  });
}

/** "01/01: parcialmente nublado · 22°–33° · UV 8,5" */
function resumoDoDia(dia: DiaClima, lang: AtrativosLang, comUv: boolean): string {
  const partes = [
    `${formatDayMonth(dia.dia, lang)}: ${conditionLabel(dia.condicao, lang).toLocaleLowerCase(atrativosLocale(lang))}`,
  ];
  if (dia.minima != null && dia.maxima != null) partes.push(`${dia.minima}°–${dia.maxima}°`);
  if (comUv && dia.uv != null) partes.push(uvLabel(dia.uv, lang));
  return partes.join(' · ');
}

function LinhaPrevisao({ previsao, lang }: { previsao: PrevisaoMunicipio; lang: AtrativosLang }) {
  const hoje = previsao.dias[0];
  const amanha = previsao.dias[1];
  if (!hoje) return null;
  return (
    <li className="min-w-0">
      <p className="font-display font-bold text-jalapao-text">{previsao.municipio}</p>
      <p className="text-sm text-jalapao-text">{resumoDoDia(hoje, lang, true)}</p>
      {previsao.atualizacao && (
        <p className="text-xs text-jalapao-textMuted">
          {interpolate(ATRATIVOS_I18N[lang].weather.cptecUpdated, {
            date: formatDayMonth(previsao.atualizacao, lang),
          })}
        </p>
      )}
      {amanha && <p className="text-sm text-jalapao-textMuted">{resumoDoDia(amanha, lang, false)}</p>}
    </li>
  );
}

function Rodape({
  snapshot,
  previsao,
  lang,
}: {
  snapshot: ClimaSnapshot;
  previsao?: PrevisaoMunicipio | null;
  lang: AtrativosLang;
}) {
  const t = ATRATIVOS_I18N[lang].weather;
  const fonte = [
    t.forecastSource,
    ...(previsao?.atualizacao
      ? [interpolate(t.updatedOn, { date: formatDayMonth(previsao.atualizacao, lang) })]
      : []),
  ].join(' · ');
  const consulta = interpolate(t.fetched, { age: snapshotAge(snapshot.buscadoEm, new Date(), lang) });
  return (
    <p className="mt-3 text-xs text-jalapao-textMuted">
      {fonte} · <FetchedAgo since={snapshot.buscadoEm} initial={consulta} />
      {snapshot.desatualizado && ` · ${t.staleSource}`}. {t.roadNote}
    </p>
  );
}

/**
 * Só no celular: avisos INMET no topo da capa de /atrativos, antes da faixa de
 * luz. De md para cima o aviso fica na faixa regional (ClimaFaixaRegional);
 * o display:none deixa um só visível e um só na árvore de acessibilidade.
 */
export function AvisosTopoCelular({ snapshot, lang }: { snapshot: ClimaSnapshot; lang: AtrativosLang }) {
  if (snapshot.avisos.length === 0) return null;
  return (
    <div data-testid="avisos-topo" className="mb-6 md:hidden">
      <Avisos avisos={snapshot.avisos} lang={lang} />
      {avisosDeLeituraAnterior(snapshot) && (
        <p className="mt-2 text-xs text-jalapao-terra">
          {ATRATIVOS_I18N[lang].weather.inmetStale}
        </p>
      )}
    </div>
  );
}

/** Faixa regional curta acima do mapa na lista de atrativos. */
export function ClimaFaixaRegional({ snapshot, lang }: { snapshot: ClimaSnapshot; lang: AtrativosLang }) {
  if (snapshot.previsoes.length === 0 && snapshot.avisos.length === 0) return null;
  // Sem previsão, no celular a faixa ficaria só com o título: o aviso já está no topo.
  const soAvisos = snapshot.previsoes.length === 0;
  return (
    <section
      aria-labelledby="clima-regiao"
      className={`mb-6 rounded-2xl border border-jalapao-border bg-jalapao-surface p-4 sm:p-5 ${
        soAvisos ? 'hidden md:block' : ''
      }`}
    >
      <h2 id="clima-regiao" className="font-display text-lg font-bold text-jalapao-text">
        {ATRATIVOS_I18N[lang].weather.regionTitle}
      </h2>
      <div className="mt-3 hidden md:block">
        <Avisos avisos={snapshot.avisos} lang={lang} />
      </div>
      {snapshot.previsoes.length > 0 && (
        <ul className="mt-3 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">
          {snapshot.previsoes.map((previsao) => (
            <LinhaPrevisao key={previsao.municipio} previsao={previsao} lang={lang} />
          ))}
        </ul>
      )}
      <Rodape snapshot={snapshot} lang={lang} />
    </section>
  );
}

/** Bloco de clima no detalhe, pelo município do atrativo. */
export function ClimaDetalhe({
  snapshot,
  municipio,
  lang,
}: {
  snapshot: ClimaSnapshot;
  municipio: string | null;
  lang: AtrativosLang;
}) {
  const t = ATRATIVOS_I18N[lang].weather;
  const previsao = previsaoDoMunicipio(snapshot, municipio);
  const avisos = avisosDoMunicipio(snapshot, municipio);
  if (!previsao && avisos.length === 0) return null;
  return (
    <section
      aria-labelledby="clima"
      className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6"
    >
      <h2 id="clima" className="font-display text-xl font-bold text-jalapao-text">
        {municipio ? interpolate(t.detailTitleIn, { place: municipio }) : t.detailTitle}
      </h2>
      <div className="mt-3">
        <Avisos avisos={avisos} lang={lang} />
      </div>
      {previsao && (
        <ul className="mt-3 space-y-2">
          {previsao.dias.slice(0, 4).map((dia) => (
            <li key={dia.dia} className="flex flex-wrap items-baseline gap-x-2 text-jalapao-text">
              <span className="font-display font-bold">{formatDayMonth(dia.dia, lang)}</span>
              <span>{conditionLabel(dia.condicao, lang)}</span>
              {dia.minima != null && dia.maxima != null && (
                <span className="text-jalapao-textMuted">
                  {dia.minima}°–{dia.maxima}°
                </span>
              )}
              {dia.uv != null && <span className="text-jalapao-textMuted">{uvLabel(dia.uv, lang)}</span>}
            </li>
          ))}
        </ul>
      )}
      <Rodape snapshot={snapshot} previsao={previsao} lang={lang} />
    </section>
  );
}

/** Versões assíncronas para Suspense: clima não bloqueia mapa/lista/detalhe. */
/**
 * Espaço da faixa enquanto CPTEC/INMET respondem (até 5 s com o cache frio):
 * sem ele a faixa entra depois e empurra o mapa para baixo. Alturas medidas
 * na faixa real por largura de tela (abaixo de md, sem o aviso INMET).
 */
export function ClimaFaixaRegionalReserva() {
  if (!climaProvavel()) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="clima-reserva"
      className="mb-6 min-h-[500px] rounded-2xl border border-jalapao-border bg-jalapao-surface p-4 min-[480px]:min-h-[290px] sm:p-5 md:min-h-[340px] lg:min-h-[220px]"
    >
      <div className="h-6 w-40 rounded bg-jalapao-terra motion-safe:animate-pulse" />
      <div className="mt-4 h-4 w-3/4 rounded bg-jalapao-terra motion-safe:animate-pulse" />
      <div className="mt-2 h-4 w-1/2 rounded bg-jalapao-terra motion-safe:animate-pulse" />
    </div>
  );
}

export async function AvisosTopoCelularAsync() {
  const lang = currentAtrativosLang();
  return <AvisosTopoCelular snapshot={await loadClimaSnapshot()} lang={lang} />;
}

export async function ClimaFaixaRegionalAsync() {
  const lang = currentAtrativosLang();
  return <ClimaFaixaRegional snapshot={await loadClimaSnapshot()} lang={lang} />;
}

export async function ClimaDetalheAsync({ municipio }: { municipio: string | null }) {
  const lang = currentAtrativosLang();
  return <ClimaDetalhe snapshot={await loadClimaSnapshot()} municipio={municipio} lang={lang} />;
}
