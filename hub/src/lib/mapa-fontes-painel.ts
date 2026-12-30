import fs from 'node:fs';
import path from 'node:path';

import { FONTES_MAPA, type FonteMapa } from './mapa-fontes';

export type FrescorStatus = 'vigente' | 'expirado' | 'indisponivel';
export type TtlOrigem = 'manifesto' | 'politica';

export interface FrescorAvaliacao {
  status: FrescorStatus;
  geradoEm: string | null;
  validoAte: string | null;
  ttlHoras: number | null;
  ttlOrigem: TtlOrigem | null;
  restanteHoras: number | null;
}

export interface ContagemMunicipio {
  ibge: string;
  nome: string;
  valor: number;
}

export interface TelemetriaMunicipioResumo {
  ibge: string;
  nome: string;
  estacoesConsultadas: number;
  estacoesComDados: number;
  chuvaMedia24hMm: number | null;
  chuvaMax24hMm: number | null;
  ultimaMedicaoUtc: string | null;
}

export interface TelemetriaPainelResumo {
  disponivel: true;
  frescor: FrescorAvaliacao;
  janelaHoras: number | null;
  estacoesConsultadas: number;
  estacoesComDados: number;
  estacoesSemDados: number;
  estacoesComFalha: number;
  ultimaMedicaoUtc: string | null;
  porMunicipio: TelemetriaMunicipioResumo[];
  sha256Curto: string | null;
  bytes: number | null;
  arquivoServidor: string;
}

export interface ResumoContagens {
  principal: string;
  detalhes: string[];
  porMunicipio?: ContagemMunicipio[];
  ucs?: string[];
  telemetriaIndisponivel?: string;
  telemetriaResumo?: TelemetriaPainelResumo;
  nota?: string;
}

export interface FontePainelResumo {
  fonte: FonteMapa;
  workflowFonte: string;
  comandoRessinc: string;
  manifestoArquivo: string;
  manifestoEncontrado: boolean;
  bytes: number | null;
  sha256: string | null;
  sha256Curto: string | null;
  frescor: FrescorAvaliacao;
  contagens: ResumoContagens;
}

export interface PainelFontesSnapshot {
  avaliadoEm: string;
  fontes: FontePainelResumo[];
  totais: {
    total: number;
    publicas: number;
    sensiveis: number;
    vigentes: number;
    expiradas: number;
    indisponiveis: number;
  };
}

interface FonteMetaConfig {
  manifestoArquivo: string;
  workflowFonte: string;
  ttlReferenciaHoras: number;
}

export const FONTE_META_CONFIG: Record<string, FonteMetaConfig> = {
  'ibge-malha-municipal': {
    manifestoArquivo: 'manifest-ibge.json',
    workflowFonte: 'ibge',
    ttlReferenciaHoras: 24 * 365, // malha anual (política de referência)
  },
  'icmbio-uc': {
    manifestoArquivo: 'manifest-icmbio.json',
    workflowFonte: 'icmbio',
    ttlReferenciaHoras: 24 * 180, // revisão semestral (política de referência)
  },
  'inpe-queimadas-agregado': {
    manifestoArquivo: 'manifest-inpe.json',
    workflowFonte: 'inpe',
    ttlReferenciaHoras: 48,
  },
  'ana-estacoes': {
    manifestoArquivo: 'manifest-ana.json',
    workflowFonte: 'ana',
    ttlReferenciaHoras: 720,
  },
};

export const MUNICIPIOS_JALAPAO_NOMES: Record<string, string> = {
  '1712702': 'Mateiros',
  '1717909': 'Ponte Alta do Tocantins',
  '1720150': 'São Félix do Tocantins',
};

export function sha256Curto(sha256: string | null | undefined, tamanho = 12): string | null {
  if (!sha256 || typeof sha256 !== 'string') return null;
  const limpo = sha256.trim().toLowerCase();
  if (!/^[a-f0-9]{12,}$/.test(limpo)) return null;
  return limpo.slice(0, tamanho);
}

export function avaliarFrescor(params: {
  geradoEm: string | null | undefined;
  validoAte?: string | null | undefined;
  ttlHoras?: number | null | undefined;
  ttlReferenciaHoras?: number | null | undefined;
  agora?: Date;
}): FrescorAvaliacao {
  const agora = params.agora ?? new Date();
  const geradoEm = typeof params.geradoEm === 'string' && params.geradoEm.trim() ? params.geradoEm.trim() : null;
  const geradoMs = geradoEm ? Date.parse(geradoEm) : Number.NaN;

  if (!geradoEm || Number.isNaN(geradoMs)) {
    return {
      status: 'indisponivel',
      geradoEm: null,
      validoAte: null,
      ttlHoras: null,
      ttlOrigem: null,
      restanteHoras: null,
    };
  }

  const validoAteBruto =
    typeof params.validoAte === 'string' && params.validoAte.trim() ? params.validoAte.trim() : null;
  const validoAteBrutoMs = validoAteBruto ? Date.parse(validoAteBruto) : Number.NaN;

  let validoAte: string | null = null;
  let validoAteMs = Number.NaN;
  let ttlHoras: number | null =
    typeof params.ttlHoras === 'number' && Number.isFinite(params.ttlHoras) && params.ttlHoras > 0
      ? params.ttlHoras
      : null;
  let ttlOrigem: TtlOrigem | null = null;

  if (validoAteBruto && !Number.isNaN(validoAteBrutoMs)) {
    validoAte = validoAteBruto;
    validoAteMs = validoAteBrutoMs;
    ttlOrigem = 'manifesto';
    if (ttlHoras === null && validoAteMs > geradoMs) {
      ttlHoras = Math.round((validoAteMs - geradoMs) / 3600000);
    }
  } else if (
    typeof params.ttlReferenciaHoras === 'number' &&
    Number.isFinite(params.ttlReferenciaHoras) &&
    params.ttlReferenciaHoras > 0
  ) {
    validoAteMs = geradoMs + params.ttlReferenciaHoras * 3600000;
    validoAte = new Date(validoAteMs).toISOString();
    ttlHoras = params.ttlReferenciaHoras;
    ttlOrigem = 'politica';
  }

  if (!validoAte || Number.isNaN(validoAteMs)) {
    return {
      status: 'indisponivel',
      geradoEm,
      validoAte: null,
      ttlHoras,
      ttlOrigem,
      restanteHoras: null,
    };
  }

  const diffMs = validoAteMs - agora.getTime();
  const status: FrescorStatus = diffMs >= 0 ? 'vigente' : 'expirado';
  const restanteHoras = Math.round(diffMs / 3600000);

  return {
    status,
    geradoEm,
    validoAte,
    ttlHoras,
    ttlOrigem,
    restanteHoras,
  };
}

function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function extrairPorMunicipio(obj: unknown): ContagemMunicipio[] | undefined {
  const rec = asRecord(obj);
  if (!rec) return undefined;
  const itens: ContagemMunicipio[] = [];
  for (const [ibge, valor] of Object.entries(rec)) {
    const n = asNumber(valor);
    if (n !== null) {
      itens.push({
        ibge,
        nome: MUNICIPIOS_JALAPAO_NOMES[ibge] ?? `IBGE ${ibge}`,
        valor: n,
      });
    }
  }
  return itens.length > 0 ? itens : undefined;
}

export function extrairResumoManifesto(
  fonteId: string,
  raw: Record<string, unknown> | null,
): ResumoContagens {
  if (!raw) {
    return {
      principal: 'Manifesto local não encontrado',
      detalhes: [],
    };
  }

  if (fonteId === 'ibge-malha-municipal') {
    const features = asNumber(raw.features);
    return {
      principal: features !== null ? `${features} municípios (TO)` : 'Contagem indisponível',
      detalhes: ['Malha municipal simplificada do Tocantins (qualidade mínima IBGE)'],
    };
  }

  if (fonteId === 'icmbio-uc') {
    const features = asNumber(raw.features);
    const ucs = Array.isArray(raw.ucs)
      ? raw.ucs.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      : [];
    const detalhes: string[] = [];
    const tol = asNumber(raw.tolerancia_graus);
    if (tol !== null) detalhes.push(`Simplificação geométrica: ${tol}°`);
    return {
      principal: features !== null ? `${features} UCs federais no recorte` : 'Contagem indisponível',
      detalhes,
      ucs: ucs.length > 0 ? ucs : undefined,
    };
  }

  if (fonteId === 'inpe-queimadas-agregado') {
    const contagens = asRecord(raw.contagens);
    const totalFocos = asNumber(contagens?.totalFocos);
    const janela = asRecord(raw.janela);
    const inicio = typeof janela?.inicio === 'string' ? janela.inicio : null;
    const fim = typeof janela?.fim === 'string' ? janela.fim : null;
    const dias = asNumber(janela?.dias);
    const detalhes: string[] = [];
    if (inicio && fim) {
      detalhes.push(`Janela ${dias ?? 7}d (UTC): ${inicio} a ${fim}`);
    }
    const linhas = asNumber(raw.linhasBrutasLidas);
    if (linhas !== null) {
      detalhes.push(`${linhas.toLocaleString('pt-BR')} linhas brutas agregadas (sem coordenadas precisas ou FRP)`);
    }
    return {
      principal:
        totalFocos !== null
          ? `${totalFocos} focos agregados (${dias ?? 7}d)`
          : 'Contagem indisponível',
      detalhes,
      porMunicipio: extrairPorMunicipio(contagens?.porMunicipio),
      nota: typeof raw.nota === 'string' ? raw.nota : undefined,
    };
  }

  if (fonteId === 'ana-estacoes') {
    const contagens = asRecord(raw.contagens);
    const totalEstacoes = asNumber(contagens?.totalEstacoes);
    const porTipo = asRecord(contagens?.porTipo);
    const operando = asRecord(contagens?.operando);
    const telemetria = asRecord(raw.telemetria);
    const detalhes: string[] = [];

    const fluv = asNumber(porTipo?.fluviometrica);
    const pluv = asNumber(porTipo?.pluviometrica);
    const telem = asNumber(porTipo?.telemetrica);
    if (fluv !== null || pluv !== null) {
      detalhes.push(
        `Tipos: ${fluv ?? 0} fluviométricas · ${pluv ?? 0} pluviométricas` +
          (telem !== null ? ` (${telem} telemétricas no cadastro)` : ''),
      );
    }

    const opSim = asNumber(operando?.sim);
    const opNao = asNumber(operando?.nao);
    if (opSim !== null || opNao !== null) {
      detalhes.push(`Situação cadastral: ${opSim ?? 0} operando · ${opNao ?? 0} inativa(s)`);
    }

    const casas = asNumber(raw.coordenadasArredondadasCasas);
    if (casas !== null) {
      detalhes.push(`Inventário com coordenadas arredondadas (${casas} casas decimais)`);
    }

    const telemetriaIndisponivel =
      telemetria && telemetria.disponivel === false
        ? typeof telemetria.motivo === 'string' && telemetria.motivo.trim()
          ? telemetria.motivo
          : 'Telemetria indisponível sem credencial.'
        : undefined;

    return {
      principal:
        totalEstacoes !== null ? `${totalEstacoes} estações no inventário` : 'Contagem indisponível',
      detalhes,
      porMunicipio: extrairPorMunicipio(contagens?.porMunicipio),
      telemetriaIndisponivel,
      nota: typeof raw.nota === 'string' ? raw.nota : undefined,
    };
  }

  return {
    principal: 'Manifesto lido',
    detalhes: [],
  };
}

export function resolveGeoDir(explicitDir?: string): string {
  if (explicitDir) return explicitDir;
  const candidatos = [
    path.join(process.cwd(), 'public', 'geo'),
    path.join(process.cwd(), 'hub', 'public', 'geo'),
  ];
  for (const dir of candidatos) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidatos[0];
}

/**
 * Diretorio server-only (fora de hub/public/) para artefatos restritos a gestao
 * autenticada (ex.: telemetria agregada ANA HidroWebService).
 */
export function resolveServerGeoDir(explicitDir?: string): string {
  if (explicitDir) return explicitDir;
  const candidatos = [
    path.join(process.cwd(), 'data', 'geo'),
    path.join(process.cwd(), 'hub', 'data', 'geo'),
  ];
  for (const dir of candidatos) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidatos[0];
}

export function lerTelemetriaAnaServidor(opts: {
  serverGeoDir: string;
  agora: Date;
}): TelemetriaPainelResumo | undefined {
  const manifestoPath = path.join(opts.serverGeoDir, 'manifest-ana-telemetria.json');
  let raw: Record<string, unknown> | null = null;
  try {
    if (fs.existsSync(manifestoPath)) {
      const parsed = JSON.parse(fs.readFileSync(manifestoPath, 'utf-8')) as unknown;
      raw = asRecord(parsed);
    }
  } catch {
    return undefined;
  }
  if (!raw || raw.fonte !== 'ana-telemetria' || raw.acesso !== 'gestao_servidor') {
    return undefined;
  }

  const resumo = asRecord(raw.resumo);
  const estacoesConsultadas = asNumber(resumo?.estacoesConsultadas);
  const estacoesComDados = asNumber(resumo?.estacoesComDados);
  if (estacoesConsultadas === null || estacoesComDados === null) {
    return undefined;
  }

  const frescor = avaliarFrescor({
    geradoEm: typeof raw.geradoEm === 'string' ? raw.geradoEm : null,
    validoAte: typeof raw.validoAte === 'string' ? raw.validoAte : null,
    ttlHoras: asNumber(raw.ttlHoras),
    ttlReferenciaHoras: 48,
    agora: opts.agora,
  });

  const porMunRaw = asRecord(resumo?.porMunicipio);
  const porMunicipio: TelemetriaMunicipioResumo[] = [];
  if (porMunRaw) {
    for (const [ibge, entry] of Object.entries(porMunRaw)) {
      const rec = asRecord(entry);
      if (!rec) continue;
      porMunicipio.push({
        ibge,
        nome:
          typeof rec.nome === 'string' && rec.nome.trim()
            ? rec.nome.trim()
            : MUNICIPIOS_JALAPAO_NOMES[ibge] ?? `IBGE ${ibge}`,
        estacoesConsultadas: asNumber(rec.estacoesConsultadas) ?? 0,
        estacoesComDados: asNumber(rec.estacoesComDados) ?? 0,
        chuvaMedia24hMm: asNumber(rec.chuvaMedia24hMm),
        chuvaMax24hMm: asNumber(rec.chuvaMax24hMm),
        ultimaMedicaoUtc:
          typeof rec.ultimaMedicaoUtc === 'string' ? rec.ultimaMedicaoUtc : null,
      });
    }
  }

  return {
    disponivel: true,
    frescor,
    janelaHoras: asNumber(raw.janelaHoras),
    estacoesConsultadas,
    estacoesComDados,
    estacoesSemDados: asNumber(resumo?.estacoesSemDados) ?? 0,
    estacoesComFalha: asNumber(resumo?.estacoesComFalha) ?? 0,
    ultimaMedicaoUtc:
      typeof resumo?.ultimaMedicaoUtc === 'string' ? resumo.ultimaMedicaoUtc : null,
    porMunicipio,
    sha256Curto: sha256Curto(typeof raw.sha256 === 'string' ? raw.sha256 : null),
    bytes: asNumber(raw.bytes),
    arquivoServidor:
      typeof raw.arquivoServidor === 'string' && raw.arquivoServidor.trim()
        ? raw.arquivoServidor.trim()
        : 'hub/data/geo/ana-telemetria-jalapao.json',
  };
}

export function lerFontesPainel(opts?: {
  geoDir?: string;
  serverGeoDir?: string;
  agora?: Date;
  fontes?: readonly FonteMapa[];
}): PainelFontesSnapshot {
  const agora = opts?.agora ?? new Date();
  const geoDir = resolveGeoDir(opts?.geoDir);
  const serverGeoDir = resolveServerGeoDir(opts?.serverGeoDir);
  const lista = opts?.fontes ?? FONTES_MAPA;

  const fontes: FontePainelResumo[] = lista.map((fonte) => {
    const cfg = FONTE_META_CONFIG[fonte.id] ?? {
      manifestoArquivo: `manifest-${fonte.id}.json`,
      workflowFonte: fonte.id,
      ttlReferenciaHoras: 0,
    };
    const manifestoPath = path.join(geoDir, cfg.manifestoArquivo);

    let raw: Record<string, unknown> | null = null;
    try {
      if (fs.existsSync(manifestoPath)) {
        const parsed = JSON.parse(fs.readFileSync(manifestoPath, 'utf-8')) as unknown;
        raw = asRecord(parsed);
      }
    } catch {
      raw = null;
    }

    const geradoEm =
      typeof raw?.geradoEm === 'string'
        ? raw.geradoEm
        : typeof raw?.capturado_em === 'string'
          ? raw.capturado_em
          : null;
    const validoAte = typeof raw?.validoAte === 'string' ? raw.validoAte : null;
    const ttlHoras = asNumber(raw?.ttlHoras);
    const bytes = asNumber(raw?.bytes);
    const sha256 = typeof raw?.sha256 === 'string' ? raw.sha256 : null;

    const frescor = avaliarFrescor({
      geradoEm,
      validoAte,
      ttlHoras,
      ttlReferenciaHoras: cfg.ttlReferenciaHoras > 0 ? cfg.ttlReferenciaHoras : null,
      agora,
    });

    const contagens = extrairResumoManifesto(fonte.id, raw);
    if (fonte.id === 'ana-estacoes') {
      const telemetriaResumo = lerTelemetriaAnaServidor({ serverGeoDir, agora });
      if (telemetriaResumo) {
        contagens.telemetriaResumo = telemetriaResumo;
        contagens.telemetriaIndisponivel = undefined;
      }
    }

    return {
      fonte,
      workflowFonte: cfg.workflowFonte,
      comandoRessinc: `gh workflow run captacao-mapa.yml -f fonte=${cfg.workflowFonte}`,
      manifestoArquivo: `/geo/${cfg.manifestoArquivo}`,
      manifestoEncontrado: raw !== null,
      bytes,
      sha256,
      sha256Curto: sha256Curto(sha256),
      frescor,
      contagens,
    };
  });

  const totais = {
    total: fontes.length,
    publicas: fontes.filter((f) => !f.fonte.sensivel).length,
    sensiveis: fontes.filter((f) => f.fonte.sensivel).length,
    vigentes: fontes.filter((f) => f.frescor.status === 'vigente').length,
    expiradas: fontes.filter((f) => f.frescor.status === 'expirado').length,
    indisponiveis: fontes.filter((f) => f.frescor.status === 'indisponivel').length,
  };

  return {
    avaliadoEm: agora.toISOString(),
    fontes,
    totais,
  };
}
