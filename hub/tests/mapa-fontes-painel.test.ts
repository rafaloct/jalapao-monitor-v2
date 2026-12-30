import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { FONTES_MAPA, fontesPublicas } from '../src/lib/mapa-fontes';
import {
  avaliarFrescor,
  lerFontesPainel,
  sha256Curto,
} from '../src/lib/mapa-fontes-painel';

// Este teste compila para hub/.next/test-dist/tests/mapa-fontes-painel.test.js.
const HUB_ROOT = path.resolve(__dirname, '..', '..', '..');
const GEO_DIR = path.join(HUB_ROOT, 'public', 'geo');
const SERVER_GEO_DIR = path.join(HUB_ROOT, 'data', 'geo');

function listarArquivosTs(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const saida: string[] = [];
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const completo = path.join(dir, entrada.name);
    if (entrada.isDirectory()) {
      saida.push(...listarArquivosTs(completo));
    } else if (entrada.isFile() && /\.(ts|tsx)$/.test(entrada.name)) {
      saida.push(completo);
    }
  }
  return saida;
}

describe('T18 painel de fontes — leitura dos manifestos reais', () => {
  it('le os 4 manifestos reais (IBGE, ICMBio, INPE, ANA) com contagens, sha256 curto e comando de re-sincronizacao', () => {
    const agora = new Date('2026-12-31T12:00:00.000Z');
    const snap = lerFontesPainel({ geoDir: GEO_DIR, serverGeoDir: SERVER_GEO_DIR, agora });

    assert.equal(snap.totais.total, 4);
    assert.equal(snap.totais.publicas, 2);
    assert.equal(snap.totais.sensiveis, 2);
    assert.equal(snap.totais.vigentes, 4);
    assert.equal(snap.totais.expiradas, 0);
    assert.equal(snap.totais.indisponiveis, 0);

    const porId = new Map(snap.fontes.map((f) => [f.fonte.id, f]));

    const ibge = porId.get('ibge-malha-municipal');
    assert.ok(ibge);
    assert.equal(ibge.manifestoEncontrado, true);
    assert.equal(ibge.fonte.estado, 'preview');
    assert.equal(ibge.fonte.sensivel, false);
    assert.equal(ibge.fonte.ligadaPorPadrao, false);
    assert.equal(ibge.fonte.arquivoLocal, '/geo/ibge-municipios-to.geojson');
    assert.equal(ibge.contagens.principal, '139 municípios (TO)');
    assert.equal(ibge.sha256Curto, 'b9496fe02934');
    assert.equal(ibge.frescor.status, 'vigente');
    assert.equal(ibge.frescor.ttlOrigem, 'politica');
    assert.equal(ibge.workflowFonte, 'ibge');
    assert.match(ibge.comandoRessinc, /captacao-mapa\.yml -f fonte=ibge$/);

    const icmbio = porId.get('icmbio-uc');
    assert.ok(icmbio);
    assert.equal(icmbio.manifestoEncontrado, true);
    assert.equal(icmbio.fonte.sensivel, false);
    assert.equal(icmbio.fonte.ligadaPorPadrao, false);
    assert.equal(icmbio.contagens.principal, '3 UCs federais no recorte');
    assert.equal(icmbio.contagens.ucs?.length, 3);
    assert.equal(icmbio.sha256Curto, 'a6f1e1e6a21f');
    assert.equal(icmbio.frescor.status, 'vigente');
    assert.equal(icmbio.workflowFonte, 'icmbio');

    const inpe = porId.get('inpe-queimadas-agregado');
    assert.ok(inpe);
    assert.equal(inpe.manifestoEncontrado, true);
    assert.equal(inpe.fonte.sensivel, true);
    assert.equal(inpe.fonte.ligadaPorPadrao, false);
    assert.equal(inpe.contagens.principal, '30 focos agregados (7d)');
    assert.deepEqual(
      inpe.contagens.porMunicipio?.map((m) => [m.ibge, m.nome, m.valor]),
      [
        ['1712702', 'Mateiros', 18],
        ['1717909', 'Ponte Alta do Tocantins', 12],
        ['1720150', 'São Félix do Tocantins', 0],
      ],
    );
    assert.equal(inpe.frescor.ttlHoras, 48);
    assert.equal(inpe.frescor.ttlOrigem, 'manifesto');
    assert.equal(inpe.frescor.status, 'vigente');
    assert.equal(inpe.sha256Curto, 'ffc86d65d865');
    assert.equal(inpe.workflowFonte, 'inpe');

    const ana = porId.get('ana-estacoes');
    assert.ok(ana);
    assert.equal(ana.manifestoEncontrado, true);
    assert.equal(ana.fonte.sensivel, true);
    assert.equal(ana.fonte.ligadaPorPadrao, false);
    assert.equal(ana.contagens.principal, '18 estações no inventário');
    assert.deepEqual(
      ana.contagens.porMunicipio?.map((m) => [m.ibge, m.valor]),
      [
        ['1712702', 8],
        ['1717909', 7],
        ['1720150', 3],
      ],
    );
    if (ana.contagens.telemetriaResumo) {
      const tr = ana.contagens.telemetriaResumo;
      assert.equal(tr.disponivel, true);
      assert.equal(ana.contagens.telemetriaIndisponivel, undefined);
      assert.ok(tr.estacoesConsultadas > 0, 'esperado ao menos 1 estacao telemetrica consultada');
      assert.ok(tr.estacoesComDados >= 0 && tr.estacoesComDados <= tr.estacoesConsultadas);
      assert.equal(tr.frescor.ttlHoras, 48);
      assert.equal(tr.frescor.ttlOrigem, 'manifesto');
      assert.ok(
        tr.frescor.status === 'vigente' || tr.frescor.status === 'expirado',
        `frescor de telemetria deve ser avaliado (recebido: ${tr.frescor.status})`,
      );
      assert.match(tr.sha256Curto ?? '', /^[a-f0-9]{12}$/);
      assert.ok(tr.porMunicipio.length > 0, 'esperado agregado municipal na telemetria');
    } else {
      assert.ok(
        ana.contagens.telemetriaIndisponivel && /HidroWebService/i.test(ana.contagens.telemetriaIndisponivel),
        'deve exibir o motivo real de telemetria indisponivel sem inventar leituras',
      );
    }
    assert.equal(ana.frescor.ttlHoras, 720);
    assert.equal(ana.frescor.ttlOrigem, 'manifesto');
    assert.equal(ana.frescor.status, 'vigente');
    assert.match(ana.sha256Curto ?? '', /^[a-f0-9]{12}$/);
    assert.equal(ana.workflowFonte, 'ana');
  });

  it('trata diretorio sem manifestos como indisponivel sem lancar excecao', () => {
    const snap = lerFontesPainel({
      geoDir: path.join(HUB_ROOT, 'public', '__nao_existe__'),
      agora: new Date('2026-12-31T12:00:00.000Z'),
    });
    assert.equal(snap.totais.total, FONTES_MAPA.length);
    assert.equal(snap.totais.indisponiveis, FONTES_MAPA.length);
    for (const item of snap.fontes) {
      assert.equal(item.manifestoEncontrado, false);
      assert.equal(item.frescor.status, 'indisponivel');
      assert.equal(item.sha256Curto, null);
    }
  });
});

describe('T18 painel de fontes — calculo de frescor e expiracao', () => {
  it('marca vigente antes e exatamente no limite de validoAte, e expirado apos o limite', () => {
    const geradoEm = '2026-12-30T17:04:54.887Z';
    const validoAte = '2027-01-01T17:04:54.887Z';

    const antes = avaliarFrescor({
      geradoEm,
      validoAte,
      ttlHoras: 48,
      agora: new Date('2026-12-31T17:04:54.887Z'),
    });
    assert.equal(antes.status, 'vigente');
    assert.equal(antes.ttlOrigem, 'manifesto');
    assert.equal(antes.ttlHoras, 48);
    assert.equal(antes.restanteHoras, 24);

    const noLimite = avaliarFrescor({
      geradoEm,
      validoAte,
      ttlHoras: 48,
      agora: new Date(validoAte),
    });
    assert.equal(noLimite.status, 'vigente');
    assert.equal(noLimite.restanteHoras, 0);

    const expirado = avaliarFrescor({
      geradoEm,
      validoAte,
      ttlHoras: 48,
      agora: new Date('2027-01-01T17:04:54.888Z'),
    });
    assert.equal(expirado.status, 'expirado');
  });

  it('calcula validade pela politica de referencia quando o manifesto nao declara validoAte (IBGE/ICMBio)', () => {
    const geradoEm = '2026-12-30T16:21:24.192Z';
    const vigente = avaliarFrescor({
      geradoEm,
      ttlReferenciaHoras: 24 * 180,
      agora: new Date('2027-03-01T00:00:00.000Z'),
    });
    assert.equal(vigente.status, 'vigente');
    assert.equal(vigente.ttlOrigem, 'politica');
    assert.equal(vigente.ttlHoras, 4320);

    const expirado = avaliarFrescor({
      geradoEm,
      ttlReferenciaHoras: 24 * 180,
      agora: new Date('2027-08-01T00:00:00.000Z'),
    });
    assert.equal(expirado.status, 'expirado');
  });

  it('retorna indisponivel para geradoEm ausente ou invalido e sha256Curto nulo para hash invalido', () => {
    assert.equal(avaliarFrescor({ geradoEm: null }).status, 'indisponivel');
    assert.equal(avaliarFrescor({ geradoEm: 'data-invalida' }).status, 'indisponivel');
    assert.equal(sha256Curto('curto'), null);
    assert.equal(sha256Curto(null), null);
    assert.equal(
      sha256Curto('B9496FE02934ED9B3FFCA90D19F7B037E0C60D841C19A79FF3C8155DC9F90820'),
      'b9496fe02934',
    );
  });

  it('marca INPE expirado apos 48h e ANA vigente ate 30d nos manifestos reais', () => {
    const apos3Dias = new Date('2027-01-03T00:00:00.000Z');
    const snap = lerFontesPainel({ geoDir: GEO_DIR, agora: apos3Dias });
    const inpe = snap.fontes.find((f) => f.fonte.id === 'inpe-queimadas-agregado');
    const ana = snap.fontes.find((f) => f.fonte.id === 'ana-estacoes');
    assert.equal(inpe?.frescor.status, 'expirado');
    assert.equal(ana?.frescor.status, 'vigente');
    assert.equal(snap.totais.expiradas, 1);
  });
});

describe('T18 garantia de isolamento — fonte sensivel fora da superficie publica', () => {
  it('fontesPublicas exclui todas as fontes marcadas como sensiveis (INPE e ANA)', () => {
    const publicas = fontesPublicas();
    assert.ok(publicas.length >= 2);
    for (const f of publicas) {
      assert.equal(f.sensivel, false, `fonte publica nao pode ser sensivel: ${f.id}`);
    }
    const ids = new Set(publicas.map((f) => f.id));
    assert.equal(ids.has('inpe-queimadas-agregado'), false);
    assert.equal(ids.has('ana-estacoes'), false);
    assert.equal(ids.has('ibge-malha-municipal'), true);
    assert.equal(ids.has('icmbio-uc'), true);
  });

  it('nenhuma rota ou componente publico referencia fontes sensiveis ou /painel/fontes', () => {
    const diretoriosPublicos = [
      path.join(HUB_ROOT, 'src', 'app', 'atrativos'),
      path.join(HUB_ROOT, 'src', 'app', 'fila'),
      path.join(HUB_ROOT, 'src', 'app', 'guia'),
      path.join(HUB_ROOT, 'src', 'app', 'tv'),
      path.join(HUB_ROOT, 'src', 'components', 'mapa'),
      path.join(HUB_ROOT, 'src', 'components', 'atrativos'),
    ];
    const arquivos = [
      path.join(HUB_ROOT, 'src', 'app', 'page.tsx'),
      ...diretoriosPublicos.flatMap((d) => listarArquivosTs(d)),
    ];
    assert.ok(arquivos.length > 5, 'esperado encontrar arquivos publicos para auditoria');

    const padroesProibidos = [
      /inpe-queimadas/i,
      /ana-estacoes/i,
      /ana-telemetria/i,
      /manifest-inpe/i,
      /manifest-ana/i,
      /hub\/data\/geo/i,
      /ANA_HIDROWEB/i,
      /\/painel\/fontes/,
      /mapa-fontes-painel/,
    ];

    for (const arquivo of arquivos) {
      const conteudo = fs.readFileSync(arquivo, 'utf-8');
      for (const regex of padroesProibidos) {
        assert.equal(
          regex.test(conteudo),
          false,
          `superficie publica ${path.relative(HUB_ROOT, arquivo)} nao pode referenciar ${regex}`,
        );
      }
    }
  });

  it('middleware e pagina /painel/fontes exigem painelAccess (area de gestao autenticada)', () => {
    const middlewareSrc = fs.readFileSync(path.join(HUB_ROOT, 'src', 'middleware.ts'), 'utf-8');
    assert.match(middlewareSrc, /\/painel\/:path\*/);
    assert.match(middlewareSrc, /painelAccess/);

    const pageSrc = fs.readFileSync(
      path.join(HUB_ROOT, 'src', 'app', 'painel', 'fontes', 'page.tsx'),
      'utf-8',
    );
    assert.match(pageSrc, /painelAccess/);
    assert.match(pageSrc, /redirect\(/);
  });

  it('TerritoryMapInner consome exclusivamente fontesPublicas() e nunca FONTES_MAPA cru', () => {
    const mapSrc = fs.readFileSync(
      path.join(HUB_ROOT, 'src', 'components', 'mapa', 'TerritoryMapInner.tsx'),
      'utf-8',
    );
    assert.match(mapSrc, /fontesPublicas/);
    assert.equal(/\bFONTES_MAPA\b/.test(mapSrc), false);
  });
});

describe('Lote B painel de fontes — telemetria ANA server-only (hub/data/geo)', () => {
  it('exibe resumo e frescor (TTL 48h) quando manifest-ana-telemetria.json existe fora de hub/public', () => {
    const tmpDir = fs.mkdtempSync(path.join(HUB_ROOT, '.next', 'ana-telem-test-'));
    try {
      const manifest = {
        fonte: 'ana-telemetria',
        acesso: 'gestao_servidor',
        arquivoServidor: 'hub/data/geo/ana-telemetria-jalapao.json',
        geradoEm: '2026-12-30T18:00:00.000Z',
        validoAte: '2027-01-01T18:00:00.000Z',
        ttlHoras: 48,
        janelaHoras: 72,
        bytes: 2048,
        sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        resumo: {
          estacoesConsultadas: 7,
          estacoesComDados: 5,
          estacoesSemDados: 2,
          estacoesComFalha: 0,
          ultimaMedicaoUtc: '2026-12-30T17:45:00.000Z',
          porMunicipio: {
            '1712702': {
              nome: 'Mateiros',
              estacoesConsultadas: 3,
              estacoesComDados: 2,
              chuvaMedia24hMm: 12.4,
              chuvaMax24hMm: 18.2,
              ultimaMedicaoUtc: '2026-12-30T17:45:00.000Z',
            },
          },
        },
      };
      fs.writeFileSync(
        path.join(tmpDir, 'manifest-ana-telemetria.json'),
        JSON.stringify(manifest, null, 2),
      );

      const vigenteSnap = lerFontesPainel({
        geoDir: GEO_DIR,
        serverGeoDir: tmpDir,
        agora: new Date('2026-12-31T18:00:00.000Z'),
      });
      const anaVigente = vigenteSnap.fontes.find((f) => f.fonte.id === 'ana-estacoes');
      assert.ok(anaVigente?.contagens.telemetriaResumo);
      assert.equal(anaVigente.contagens.telemetriaIndisponivel, undefined);
      assert.equal(anaVigente.contagens.telemetriaResumo.frescor.status, 'vigente');
      assert.equal(anaVigente.contagens.telemetriaResumo.frescor.ttlHoras, 48);
      assert.equal(anaVigente.contagens.telemetriaResumo.estacoesConsultadas, 7);
      assert.equal(anaVigente.contagens.telemetriaResumo.estacoesComDados, 5);
      assert.equal(anaVigente.contagens.telemetriaResumo.sha256Curto, '0123456789ab');
      assert.equal(anaVigente.contagens.telemetriaResumo.porMunicipio.length, 1);

      const expiradoSnap = lerFontesPainel({
        geoDir: GEO_DIR,
        serverGeoDir: tmpDir,
        agora: new Date('2027-01-02T00:00:00.000Z'),
      });
      const anaExpirado = expiradoSnap.fontes.find((f) => f.fonte.id === 'ana-estacoes');
      assert.equal(anaExpirado?.contagens.telemetriaResumo?.frescor.status, 'expirado');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
