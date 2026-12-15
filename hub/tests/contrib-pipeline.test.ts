import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { processPhoto, type NewMediaRecord, type PhotoInput, type PipelineDeps } from '../src/lib/contrib/pipeline';

const NOW = new Date('2026-12-15T14:00:00.000Z');

async function photo(w = 1200, h = 900, seed = 1): Promise<Uint8Array> {
  // Imagem sintética com variação (dHash distinto por seed), sem EXIF.
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    raw[i] = (x * seed + y) % 256;
    raw[i + 1] = (y * 2 + seed * 40) % 256;
    raw[i + 2] = ((x ^ y) * seed) % 256;
  }
  return new Uint8Array(await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer());
}

function deps(over: Partial<PipelineDeps> = {}) {
  const saved: { record: NewMediaRecord; jpeg: Buffer }[] = [];
  const d: PipelineDeps = {
    now: () => NOW,
    verifyTurnstile: async (t) => t === 'ok',
    allowIp: () => true,
    hashDevice: (id) => `h${id}`.padEnd(64, '0').slice(0, 64),
    findPlace: async (id) => (id === 'placeaaaaaaaaaa' ? { id, latitude: -10.1, longitude: -46.8, approximate: false } : null),
    countDeviceToday: async () => ({ place: 0, total: 0 }),
    recentHashes: async () => [],
    vision: async () => ({
      safe: { adult: 'VERY_UNLIKELY', violence: 'VERY_UNLIKELY', racy: 'UNLIKELY' },
      faces: [{ boundingPoly: { vertices: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }, { x: 100, y: 200 }] } }],
      text: [],
    }),
    save: async (record, jpeg) => {
      saved.push({ record, jpeg });
      return 'mediaaaaaaaaaaa';
    },
    ...over,
  };
  return { d, saved };
}

async function input(over: Partial<PhotoInput> = {}): Promise<PhotoInput> {
  return {
    placeId: 'placeaaaaaaaaaa',
    file: await photo(),
    caption: 'Água clara',
    capturedAtClient: '2026-12-15T13:52:00.000Z',
    lat: -10.1005,
    lng: -46.8,
    accuracyM: 12,
    deviceId: 'device-1234567890abcdef',
    turnstileToken: 'ok',
    ip: '203.0.113.9',
    ...over,
  };
}

describe('CTB · pipeline de foto do visitante', () => {
  it('foto boa: grava recebida, sem EXIF, rosto desfocado, só distância', async () => {
    const { d, saved } = deps();
    const r = await processPhoto(await input(), d);
    assert.deepEqual(r, { ok: true, id: 'mediaaaaaaaaaaa', status: 'recebida', facesBlurred: 1, visionOk: true });
    const rec = saved[0].record;
    assert.equal(rec.status, 'recebida');
    assert.equal(rec.source, 'visitante');
    assert.equal(rec.license, 'CC-BY-4.0');
    assert.ok(rec.distance_m !== null && rec.distance_m < 100);
    assert.equal('lat' in rec || 'latitude' in rec, false);
    assert.equal(rec.phash.length, 16);
    const meta = await sharp(saved[0].jpeg).metadata();
    assert.equal(meta.exif, undefined);
    assert.ok(Math.max(meta.width!, meta.height!) <= 1600);
  });

  it('portão: robô, aparelho, local, limites', async () => {
    assert.equal((await processPhoto(await input({ turnstileToken: 'x' }), deps().d)).ok, false);
    assert.deepEqual(await processPhoto(await input({ deviceId: '../x' }), deps().d), { ok: false, code: 'aparelho_invalido', http: 400 });
    assert.deepEqual(await processPhoto(await input({ placeId: 'outroaaaaaaaaaa' }), deps().d), { ok: false, code: 'local_invalido', http: 404 });
    const lim = deps({ countDeviceToday: async () => ({ place: 5, total: 5 }) });
    assert.deepEqual(await processPhoto(await input(), lim.d), { ok: false, code: 'limite_local', http: 429 });
    const ipd = deps({ allowIp: () => false });
    assert.deepEqual(await processPhoto(await input(), ipd.d), { ok: false, code: 'limite_ip', http: 429 });
  });

  it('recusas: antiga, longe, pequena, repetida, imprópria, print', async () => {
    const code = async (i: Partial<PhotoInput>, o: Partial<PipelineDeps> = {}) => {
      const r = await processPhoto(await input(i), deps(o).d);
      return r.ok ? 'ok' : r.code;
    };
    assert.equal(await code({ capturedAtClient: '2026-12-12T10:00:00.000Z' }), 'antiga');
    assert.equal(await code({ lat: -10.2, lng: -46.8 }), 'fora_do_local');
    assert.equal(await code({ file: await photo(500, 400) }), 'baixa_qualidade');
    assert.equal(await code({ file: new TextEncoder().encode('não é imagem') }), 'baixa_qualidade');
    const { d, saved } = deps();
    await processPhoto(await input(), d);
    assert.equal(await code({}, { recentHashes: async () => [{ id: 'x', phash: saved[0].record.phash }] }), 'repetida');
    assert.equal(await code({}, { vision: async () => ({ safe: { adult: 'LIKELY' }, faces: [], text: [] }) }), 'impropria');
    const big = { boundingPoly: { vertices: [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 400 }, { x: 0, y: 400 }] } };
    assert.equal(await code({}, { vision: async () => ({ safe: {}, faces: [], text: [big, big] }) }), 'print_texto');
    assert.equal(await code({ caption: 'www.spam.com' }), 'legenda');
  });

  it('longe de coordenada aproximada não recusa; sem localização marca', async () => {
    const far = deps({ findPlace: async (id) => ({ id, latitude: -10.1, longitude: -46.8, approximate: true }) });
    assert.equal((await processPhoto(await input({ lat: -10.3 }), far.d)).ok, true);
    const { d, saved } = deps();
    assert.equal((await processPhoto(await input({ lat: null, lng: null }), d)).ok, true);
    assert.equal(saved[0].record.distance_m, null);
    assert.equal(saved[0].record.checks.sem_localizacao, true);
  });

  it('Vision fora do ar: grava para moderação, sem publicar', async () => {
    const { d, saved } = deps({ vision: async () => { throw new Error('503'); } });
    const r = await processPhoto(await input(), d);
    assert.equal(r.ok && r.visionOk, false);
    assert.equal(saved[0].record.checks.vision, 'indisponivel');
    assert.equal(saved[0].record.status, 'recebida');
  });
});
