import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MUNICIPIOS_CLIMA,
  avisosDoMunicipio,
  avisosVigentes,
  idadeSnapshot,
  parsePrevisaoCptec,
  previsaoDoMunicipio,
  rotuloCondicao,
  rotuloDia,
  type ClimaSnapshot,
} from '../src/lib/clima';

// XML real do CPTEC (Mateiros, capturado 2026-12-31) — sem mm/probabilidade.
const XML_MATEIROS =
  "<?xml version='1.0' encoding='ISO-8859-1'?><cidade><nome>Mateiros</nome><uf>TO</uf>" +
  '<atualizacao>2026-12-31</atualizacao>' +
  '<previsao><dia>2027-01-01</dia><tempo>pn</tempo><maxima>32</maxima><minima>22</minima><iuv>0.0</iuv></previsao>' +
  '<previsao><dia>2027-01-02</dia><tempo>ci</tempo><maxima>33</maxima><minima>22</minima><iuv>8.5</iuv></previsao>' +
  '</cidade>';

test('clima: municípios com IDs CPTEC e geocódigos IBGE conferidos', () => {
  assert.deepEqual(
    MUNICIPIOS_CLIMA.map((m) => [m.nome, m.cptecId, m.ibge]),
    [
      ['Mateiros', 3194, '1712702'],
      ['Novo Acordo', 3582, '1715101'],
      ['Ponte Alta do Tocantins', 4101, '1717909'],
      ['São Félix do Tocantins', 4802, '1720150'],
    ],
  );
});

test('clima: parse CPTEC rotula dia, condição e omite UV zero', () => {
  const previsao = parsePrevisaoCptec(XML_MATEIROS, 'Mateiros');
  assert.ok(previsao);
  assert.equal(previsao.atualizacao, '2026-12-31');
  assert.equal(previsao.dias.length, 2);
  assert.deepEqual(previsao.dias[0], {
    dia: '2027-01-01',
    condicao: 'Parcialmente nublado',
    maxima: 32,
    minima: 22,
    uv: null,
  });
  assert.equal(previsao.dias[1].condicao, 'Chuvas isoladas');
  assert.equal(previsao.dias[1].uv, 8.5);
  assert.equal(parsePrevisaoCptec('<html>erro</html>', 'Mateiros'), null);
  assert.equal(rotuloCondicao('xx'), 'Condição xx');
  assert.equal(rotuloDia('2027-01-01'), '01/01');
});

// Recorte do payload real do INMET (aviso 29030, Chuvas Intensas).
const PAYLOAD_INMET = {
  hoje: [
    {
      id_aviso: 29030,
      descricao: 'Chuvas Intensas',
      severidade: 'Perigo Potencial',
      inicio: '2026-12-31 08:58',
      fim: '2027-01-01 23:59',
      geocodes: '1712702,1715101,1720150,1702109',
      riscos: ['Chuva entre 20 e 30 mm/h ou até 50 mm/dia.'],
    },
    {
      id_aviso: 999,
      descricao: 'Onda de Calor',
      severidade: 'Grande Perigo',
      inicio: '2026-12-27 08:45',
      fim: '2027-01-02 23:59',
      geocodes: '3550308',
      riscos: [],
    },
  ],
  futuro: [
    {
      id_aviso: 29030,
      descricao: 'Chuvas Intensas',
      severidade: 'Perigo Potencial',
      inicio: '2026-12-31 08:58',
      fim: '2027-01-01 23:59',
      geocodes: '1712702,1715101,1720150',
      riscos: ['duplicado hoje/futuro'],
    },
    {
      id_aviso: 29034,
      descricao: 'Tempestade',
      severidade: 'Perigo Potencial',
      inicio: '2027-01-02 00:00',
      fim: '2027-01-02 23:59',
      geocodes: '1712702,1717909',
      riscos: [],
    },
  ],
};

test('clima: INMET só vigente, deduplicado e casado por geocódigo', () => {
  const vigentes = avisosVigentes(PAYLOAD_INMET, '2026-12-31 22:00');
  assert.equal(vigentes.length, 1);
  assert.equal(vigentes[0].id, 29030);
  assert.deepEqual(vigentes[0].municipios, [
    'Mateiros',
    'Novo Acordo',
    'São Félix do Tocantins',
  ]);
  // Depois do fim, nenhum aviso (sem banner fabricado).
  assert.equal(avisosVigentes(PAYLOAD_INMET, '2027-01-03 00:00').length, 0);
});

test('clima: idade do snapshot e seleção por município', () => {
  const agora = new Date('2027-01-01T01:00:00Z');
  assert.equal(idadeSnapshot('2027-01-01T00:35:00Z', agora), 'há 25 min');
  assert.equal(idadeSnapshot('2026-12-31T22:00:00Z', agora), 'há 3 h');
  const snapshot: ClimaSnapshot = {
    buscadoEm: '2027-01-01T00:00:00Z',
    desatualizado: false,
    previsoes: [parsePrevisaoCptec(XML_MATEIROS, 'Mateiros')!],
    avisos: avisosVigentes(PAYLOAD_INMET, '2026-12-31 22:00'),
    falhas: [],
  };
  assert.equal(previsaoDoMunicipio(snapshot, 'Mateiros')?.municipio, 'Mateiros');
  assert.equal(previsaoDoMunicipio(snapshot, 'Palmas'), null);
  assert.equal(avisosDoMunicipio(snapshot, 'Ponte Alta do Tocantins').length, 0);
  assert.equal(avisosDoMunicipio(snapshot, 'Mateiros').length, 1);
});
