import { climaProvavel, loadClimaSnapshot } from '@/lib/clima-data';
import {
  avisosDeLeituraAnterior,
  avisosDoMunicipio,
  idadeSnapshot,
  previsaoDoMunicipio,
  rotuloDia,
  type AvisoInmet,
  type ClimaSnapshot,
  type PrevisaoMunicipio,
} from '@/lib/clima';

// Clima do viajante (#503): CPTEC/INPE + avisos INMET, por município.
// Sem mm/probabilidade (a fonte não fornece), sem inferência de estrada.

function fmtFimAviso(fim: string): string {
  const [data, hora] = fim.split(' ');
  return `${rotuloDia(data)} às ${hora}`;
}

function Avisos({ avisos }: { avisos: AvisoInmet[] }) {
  if (avisos.length === 0) return null;
  return (
    <ul className="space-y-2">
      {avisos.map((aviso) => (
        <li
          key={aviso.id}
          className="rounded-xl border-2 border-jalapao-primary bg-jalapao-terra p-3 text-sm text-jalapao-text"
          role="alert"
        >
          <p className="font-bold">
            Aviso INMET: {aviso.descricao}
            {aviso.severidade ? ` (${aviso.severidade.toLowerCase()})` : ''} —{' '}
            {aviso.municipios.join(', ')} · válido até {fmtFimAviso(aviso.fim)}
          </p>
          {aviso.riscos && <p className="mt-1">{aviso.riscos}</p>}
          <p className="mt-1 text-jalapao-textMuted">
            Fonte: INMET ·{' '}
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
      ))}
    </ul>
  );
}

function LinhaPrevisao({ previsao }: { previsao: PrevisaoMunicipio }) {
  const hoje = previsao.dias[0];
  const amanha = previsao.dias[1];
  if (!hoje) return null;
  return (
    <li className="min-w-0">
      <p className="font-display font-bold text-jalapao-text">{previsao.municipio}</p>
      <p className="text-sm text-jalapao-text">
        {rotuloDia(hoje.dia)}: {hoje.condicao.toLowerCase()}
        {hoje.minima != null && hoje.maxima != null && (
          <>
            {' '}
            · {hoje.minima}°–{hoje.maxima}°
          </>
        )}
        {hoje.uv != null && <> · UV {hoje.uv}</>}
      </p>
      {previsao.atualizacao && (
        <p className="text-xs text-jalapao-textMuted">
          CPTEC atualizado em {rotuloDia(previsao.atualizacao)}
        </p>
      )}
      {amanha && (
        <p className="text-sm text-jalapao-textMuted">
          {rotuloDia(amanha.dia)}: {amanha.condicao.toLowerCase()}
          {amanha.minima != null && amanha.maxima != null && (
            <>
              {' '}
              · {amanha.minima}°–{amanha.maxima}°
            </>
          )}
        </p>
      )}
    </li>
  );
}

function Rodape({
  snapshot,
  previsao,
}: {
  snapshot: ClimaSnapshot;
  previsao?: PrevisaoMunicipio | null;
}) {
  return (
    <p className="mt-3 text-xs text-jalapao-textMuted">
      Previsão por município: CPTEC/INPE
      {previsao?.atualizacao && ` · atualizado em ${rotuloDia(previsao.atualizacao)}`}
      {` · consultado ${idadeSnapshot(snapshot.buscadoEm, new Date())}`}
      {snapshot.desatualizado && ' · fonte indisponível agora, mostrando a última leitura'}
      . Chuva prevista não diz como está a estrada de areia/terra: confirme com guia ou condutor
      antes de sair.
    </p>
  );
}

/**
 * Só no celular: avisos INMET no topo da capa de /atrativos, antes da faixa de
 * luz. De md para cima o aviso fica na faixa regional (ClimaFaixaRegional);
 * o display:none deixa um só visível e um só na árvore de acessibilidade.
 */
export function AvisosTopoCelular({ snapshot }: { snapshot: ClimaSnapshot }) {
  if (snapshot.avisos.length === 0) return null;
  return (
    <div data-testid="avisos-topo" className="mb-6 md:hidden">
      <Avisos avisos={snapshot.avisos} />
      {avisosDeLeituraAnterior(snapshot) && (
        <p className="mt-2 text-xs text-jalapao-terra">
          INMET indisponível agora, mostrando a última leitura.
        </p>
      )}
    </div>
  );
}

/** Faixa regional curta acima do mapa na lista de atrativos. */
export function ClimaFaixaRegional({ snapshot }: { snapshot: ClimaSnapshot }) {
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
        Clima na região
      </h2>
      <div className="mt-3 hidden md:block">
        <Avisos avisos={snapshot.avisos} />
      </div>
      {snapshot.previsoes.length > 0 && (
        <ul className="mt-3 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4">
          {snapshot.previsoes.map((previsao) => (
            <LinhaPrevisao key={previsao.municipio} previsao={previsao} />
          ))}
        </ul>
      )}
      <Rodape snapshot={snapshot} />
    </section>
  );
}

/** Bloco de clima no detalhe, pelo município do atrativo. */
export function ClimaDetalhe({
  snapshot,
  municipio,
}: {
  snapshot: ClimaSnapshot;
  municipio: string | null;
}) {
  const previsao = previsaoDoMunicipio(snapshot, municipio);
  const avisos = avisosDoMunicipio(snapshot, municipio);
  if (!previsao && avisos.length === 0) return null;
  return (
    <section
      aria-labelledby="clima"
      className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6"
    >
      <h2 id="clima" className="font-display text-xl font-bold text-jalapao-text">
        Clima{municipio ? ` em ${municipio}` : ''}
      </h2>
      <div className="mt-3">
        <Avisos avisos={avisos} />
      </div>
      {previsao && (
        <ul className="mt-3 space-y-2">
          {previsao.dias.slice(0, 4).map((dia) => (
            <li key={dia.dia} className="flex flex-wrap items-baseline gap-x-2 text-jalapao-text">
              <span className="font-display font-bold">{rotuloDia(dia.dia)}</span>
              <span>{dia.condicao}</span>
              {dia.minima != null && dia.maxima != null && (
                <span className="text-jalapao-textMuted">
                  {dia.minima}°–{dia.maxima}°
                </span>
              )}
              {dia.uv != null && <span className="text-jalapao-textMuted">UV {dia.uv}</span>}
            </li>
          ))}
        </ul>
      )}
      <Rodape snapshot={snapshot} previsao={previsao} />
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
  return <AvisosTopoCelular snapshot={await loadClimaSnapshot()} />;
}

export async function ClimaFaixaRegionalAsync() {
  return <ClimaFaixaRegional snapshot={await loadClimaSnapshot()} />;
}

export async function ClimaDetalheAsync({ municipio }: { municipio: string | null }) {
  return <ClimaDetalhe snapshot={await loadClimaSnapshot()} municipio={municipio} />;
}
