import {
  FALHA_INMET,
  MUNICIPIOS_CLIMA,
  avisosVigentes,
  parsePrevisaoCptec,
  type ClimaSnapshot,
  type PrevisaoMunicipio,
} from './clima';

// Snapshot no servidor (#503): busca CPTEC/INPE + INMET no máximo a cada hora,
// serve do cache em memória e, se as fontes falharem, devolve o último
// snapshot bom marcado como desatualizado (a tela mostra a idade do dado).
// Sem snapshot nenhum, devolve vazio e a tela simplesmente não mostra clima.

const TTL_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 5000;

let cache: { snapshot: ClimaSnapshot; expiraEm: number } | null = null;
let emVoo: Promise<ClimaSnapshot> | null = null;

async function buscarTexto(url: string, headers: Record<string, string> = {}): Promise<string> {
  const resp = await fetch(url, {
    headers: { 'user-agent': 'JalapaoMonitor/1.0 (+https://jalapao.ipexdesenvolvimento.cloud)', ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  // CPTEC responde ISO-8859-1; decodificar explicitamente.
  const buf = await resp.arrayBuffer();
  return new TextDecoder('iso-8859-1').decode(buf);
}

function agoraBrasilia(): string {
  // "AAAA-MM-DD HH:MM" em America/Sao_Paulo, formato do inicio/fim do INMET.
  const partes = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
  return partes.replace(',', '');
}

async function buscarSnapshot(): Promise<ClimaSnapshot> {
  const falhas: string[] = [];
  const previsoes: PrevisaoMunicipio[] = [];
  const buscarCptec = Promise.all(
    MUNICIPIOS_CLIMA.map(async (m) => {
      try {
        const xml = await buscarTexto(
          `https://servicos.cptec.inpe.br/XML/cidade/${m.cptecId}/previsao.xml`,
        );
        const previsao = parsePrevisaoCptec(xml, m.nome);
        if (previsao) previsoes.push(previsao);
        else falhas.push(`CPTEC ${m.nome}`);
      } catch {
        falhas.push(`CPTEC ${m.nome}`);
      }
    }),
  );
  let inmetOk = false;
  const buscarInmet = (async (): Promise<ClimaSnapshot['avisos']> => {
    try {
      const resp = await fetch('https://apiprevmet3.inmet.gov.br/avisos/ativos', {
        headers: {
          'user-agent':
            'Mozilla/5.0 (compatible; JalapaoMonitor/1.0; +https://jalapao.ipexdesenvolvimento.cloud)',
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      inmetOk = true;
      return avisosVigentes(await resp.json(), agoraBrasilia());
    } catch {
      falhas.push(FALHA_INMET);
      return [];
    }
  })();
  const [, avisos] = await Promise.all([buscarCptec, buscarInmet]);
  previsoes.sort(
    (a, b) =>
      MUNICIPIOS_CLIMA.findIndex((m) => m.nome === a.municipio) -
      MUNICIPIOS_CLIMA.findIndex((m) => m.nome === b.municipio),
  );


  return {
    buscadoEm: new Date().toISOString(),
    desatualizado: false,
    previsoes,
    avisos,
    falhas,
    inmetOk,
  } as ClimaSnapshot & { inmetOk: boolean };
}

function somenteVigentes(snapshot: ClimaSnapshot): ClimaSnapshot {
  const agora = agoraBrasilia();
  return {
    ...snapshot,
    avisos: snapshot.avisos.filter((a) => agora >= a.inicio && agora <= a.fim),
  };
}

/**
 * Vale reservar espaço para o clima enquanto ele carrega? Não, se a última
 * consulta voltou vazia (fontes fora do ar): a reserva sumiria e a página
 * saltaria para cima.
 */
export function climaProvavel(): boolean {
  if (!cache) return true;
  const { previsoes, avisos } = somenteVigentes(cache.snapshot);
  return previsoes.length > 0 || avisos.length > 0;
}

export async function loadClimaSnapshot(): Promise<ClimaSnapshot> {
  const agora = Date.now();
  if (cache && agora < cache.expiraEm) return somenteVigentes(cache.snapshot);
  if (!emVoo) {
    emVoo = buscarSnapshot()
      .then((buscado) => {
        const { inmetOk, ...snapshot } = buscado as ClimaSnapshot & { inmetOk?: boolean };
        if (cache && (snapshot.previsoes.length === 0 || !inmetOk)) {
          // Fallback por fonte: preserva o que respondeu agora, completa com
          // o último snapshot bom no que falhou, marcado e datado.
          const mesclado: ClimaSnapshot = {
            buscadoEm: snapshot.previsoes.length > 0 ? snapshot.buscadoEm : cache.snapshot.buscadoEm,
            desatualizado: true,
            previsoes:
              snapshot.previsoes.length > 0 ? snapshot.previsoes : cache.snapshot.previsoes,
            avisos: inmetOk ? snapshot.avisos : cache.snapshot.avisos,
            falhas: snapshot.falhas,
          };
          cache = { snapshot: mesclado, expiraEm: Date.now() + RETRY_MS };
          return somenteVigentes(mesclado);
        }
        cache = { snapshot, expiraEm: Date.now() + (snapshot.falhas.length ? RETRY_MS : TTL_MS) };
        return somenteVigentes(snapshot);
      })
      .catch(() => {
        if (cache) {
          const stale = { ...cache.snapshot, desatualizado: true };
          cache = { snapshot: stale, expiraEm: Date.now() + RETRY_MS };
          return somenteVigentes(stale);
        }
        return {
          buscadoEm: new Date().toISOString(),
          desatualizado: true,
          previsoes: [],
          avisos: [],
          falhas: ['CPTEC', FALHA_INMET],
        };
      })
      .finally(() => {
        emVoo = null;
      });
  }
  return emVoo;
}
