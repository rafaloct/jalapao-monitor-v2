import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  FIELD_APP_PACKAGES,
  TWA_SCOPE,
  buildAssetLinks,
  buildTouristManifest,
  isValidTwaPackage,
  normalizeFingerprint,
  parseFingerprints,
} from '../src/lib/tourist-twa';

// Impressões digitais de exemplo (não correspondem a nenhuma chave real).
const FP_A_HEX = 'AB'.repeat(32);
const FP_A = Array(32).fill('AB').join(':');
const FP_B = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(':');

describe('manifesto do app do turista', () => {
  const m = buildTouristManifest();
  it('segue os critérios de aceite da #268', () => {
    assert.equal(m.name, 'Atrativos do Jalapão');
    assert.equal(m.short_name, 'Jalapão');
    assert.equal(m.start_url, '/atrativos');
    assert.equal(m.scope, '/atrativos');
    assert.equal(m.display, 'standalone');
    assert.equal(m.theme_color, '#9C4A1E');
    assert.equal(m.background_color, '#FAF6F3');
    assert.equal(m.lang, 'pt-BR');
  });
  it('tem ícones 192, 512 e maskable', () => {
    const sizes = m.icons.filter((i) => i.purpose !== 'maskable').map((i) => i.sizes);
    assert.deepEqual(sizes.sort(), ['192x192', '512x512']);
    assert.ok(m.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
    for (const icon of m.icons) assert.ok(icon.src.startsWith('/'));
  });
  it('start_url fica dentro do escopo, e o escopo não abre o painel', () => {
    assert.ok(m.start_url.startsWith(m.scope));
    assert.equal(TWA_SCOPE, '/atrativos');
    assert.notEqual(m.scope, '/');
  });
});

describe('impressões digitais SHA-256', () => {
  it('normaliza com ou sem dois-pontos e em minúsculas', () => {
    assert.equal(normalizeFingerprint(FP_A_HEX), FP_A);
    assert.equal(normalizeFingerprint(FP_A.toLowerCase()), FP_A);
    assert.equal(normalizeFingerprint(`  ${FP_A}  `), FP_A);
  });
  it('recusa o que não é SHA-256 completo', () => {
    assert.equal(normalizeFingerprint(''), null);
    assert.equal(normalizeFingerprint('AB:CD'), null);
    assert.equal(normalizeFingerprint('ZZ'.repeat(32)), null);
    // SHA-1 (20 bytes) não serve para Asset Links.
    assert.equal(normalizeFingerprint('AB'.repeat(20)), null);
  });
  it('lê listas separadas por vírgula, ponto e vírgula ou espaço, sem repetir', () => {
    assert.deepEqual(parseFingerprints(`${FP_A}, ${FP_B};${FP_A_HEX}\n lixo`), [FP_A, FP_B]);
    assert.deepEqual(parseFingerprints(undefined), []);
    assert.deepEqual(parseFingerprints(''), []);
  });
});

describe('pacote da TWA', () => {
  it('aceita um nome de pacote Android válido', () => {
    assert.equal(isValidTwaPackage('org.exemplo.jalapao.atrativos'), true);
  });
  it('recusa placeholder, nome inválido e vazio', () => {
    assert.equal(isValidTwaPackage('<PACOTE_TWA>'), false);
    assert.equal(isValidTwaPackage('semponto'), false);
    assert.equal(isValidTwaPackage('org.1exemplo.app'), false);
    assert.equal(isValidTwaPackage(''), false);
    assert.equal(isValidTwaPackage(undefined), false);
  });
  it('nunca aceita o pacote do app de campo', () => {
    for (const pkg of FIELD_APP_PACKAGES) assert.equal(isValidTwaPackage(pkg), false);
  });
});

describe('/.well-known/assetlinks.json', () => {
  it('com as variáveis vazias devolve []', () => {
    assert.deepEqual(buildAssetLinks({}), []);
    assert.deepEqual(buildAssetLinks({ TWA_PACKAGE: '', TWA_SHA256_FINGERPRINTS: '' }), []);
  });
  it('sem impressão digital válida devolve []', () => {
    assert.deepEqual(buildAssetLinks({ TWA_PACKAGE: 'org.exemplo.app', TWA_SHA256_FINGERPRINTS: 'xyz' }), []);
  });
  it('com o pacote do app de campo devolve []', () => {
    assert.deepEqual(
      buildAssetLinks({ TWA_PACKAGE: FIELD_APP_PACKAGES[0], TWA_SHA256_FINGERPRINTS: FP_A }),
      [],
    );
  });
  it('monta a declaração no formato do Google', () => {
    const links = buildAssetLinks({
      TWA_PACKAGE: ' org.exemplo.app ',
      TWA_SHA256_FINGERPRINTS: `${FP_A_HEX},${FP_B}`,
    });
    assert.deepEqual(links, [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'org.exemplo.app',
          sha256_cert_fingerprints: [FP_A, FP_B],
        },
      },
    ]);
    // O JSON servido é exatamente este array.
    assert.equal(JSON.parse(JSON.stringify(links))[0].target.package_name, 'org.exemplo.app');
  });
});

describe('rodapé completo de /atrativos', () => {
  it('não expõe links fora do escopo v1 da TWA', () => {
    const footer = readFileSync('src/components/InstitutionalFooter.tsx', 'utf8');
    assert.doesNotMatch(footer, /href="\/fila"/);
    assert.doesNotMatch(footer, /href="\/tv"/);
    assert.doesNotMatch(footer, /Minha fila|Telão/);
    assert.match(footer, /href="\/atrativos\/privacidade"/);
    assert.match(footer, /href="\/atrativos\/termos"/);
  });
});
