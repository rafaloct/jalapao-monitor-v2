import {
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
      return avisosVigentes(await resp.json(), agoraBrasilia());
    } catch {
      falhas.push('INMET avisos');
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
  };
}

export async function loadClimaSnapshot(): Promise<ClimaSnapshot> {
  const agora = Date.now();
  if (cache && agora < cache.expiraEm) return cache.snapshot;
  if (!emVoo) {
    emVoo = buscarSnapshot()
      .then((snapshot) => {
        if (snapshot.previsoes.length === 0 && cache) {
          // Fontes fora do ar: último snapshot bom, marcado e datado.
          return { ...cache.snapshot, desatualizado: true, falhas: snapshot.falhas };
        }
        cache = { snapshot, expiraEm: Date.now() + TTL_MS };
        return snapshot;
      })
      .catch(() => {
        if (cache) return { ...cache.snapshot, desatualizado: true };
        return {
          buscadoEm: new Date().toISOString(),
          desatualizado: true,
          previsoes: [],
          avisos: [],
          falhas: ['CPTEC', 'INMET avisos'],
        };
      })
      .finally(() => {
        emVoo = null;
      });
  }
  return emVoo;
}
