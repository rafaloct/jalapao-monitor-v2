import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  SESSION_MAX_AGE_S,
  buildSession,
  decodeSession,
  encodeSession,
  isSessionActive,
  isSessionExpired,
  safeNextPath,
  validateLoginInput,
} from '../src/lib/auth';

/**
 * PAY-7b — regras puras de sessão do hub: codec do cookie, validação de
 * entrada, expiração e sanitização de redirect. Cookie é input hostil —
 * parse precisa ser estrito e nunca lançar.
 */

function sampleSession(exp: number) {
  return {
    token: 'eyJhbGciOiJIUzI1NiJ9.token-falso-de-teste',
    exp,
    model: {
      id: 'user123',
      email: 'agente@jalapao.test',
      role: 'agente_arrecadador',
      place_id: 'hg806minn0x4irp',
      name: 'Agente Teste',
    },
  };
}

describe('PAY-7b · codec do cookie de sessão', () => {
  it('round-trip preserva payload completo', () => {
    const session = sampleSession(1700000000);
    const decoded = decodeSession(encodeSession(session));
    assert.deepEqual(decoded, session);
  });

  it('round-trip preserva unicode (nome com acentos)', () => {
    const session = sampleSession(1700000000);
    session.model.name = 'José Araújo — Çãõ';
    const decoded = decodeSession(encodeSession(session));
    assert.equal(decoded?.model.name, 'José Araújo — Çãõ');
  });

  it('valor codificado é URL-safe (sem +/=/)', () => {
    const encoded = encodeSession(sampleSession(1700000000));
    assert.match(encoded, /^[A-Za-z0-9\-_]+$/);
  });

  it('rejeita entradas hostis sem lançar', () => {
    assert.equal(decodeSession(null), null);
    assert.equal(decodeSession(undefined), null);
    assert.equal(decodeSession(''), null);
    assert.equal(decodeSession('não-é-base64!!!'), null);
    assert.equal(decodeSession('AAAA'), null); // base64 válido, JSON não
    assert.equal(decodeSession('a'.repeat(9000)), null); // grande demais
    assert.equal(decodeSession('{"json":"direto"}'), null); // charset inválido
  });

  it('rejeita payload com campos estruturais ausentes', () => {
    const base = sampleSession(1700000000);
    for (const mutate of [
      (s: Record<string, unknown>) => { s.token = ''; },
      (s: Record<string, unknown>) => { delete s.exp; },
      (s: Record<string, unknown>) => { delete s.model; },
      (s: Record<string, unknown>) => { (s.model as Record<string, unknown>).id = ''; },
    ]) {
      const copy = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      mutate(copy);
      assert.equal(decodeSession(encodeSession(copy as never)), null);
    }
  });
});

describe('PAY-7b · expiração', () => {
  it('expirada quando now >= exp', () => {
    assert.equal(isSessionExpired({ exp: 100 }, 100), true);
    assert.equal(isSessionExpired({ exp: 100 }, 99), false);
  });

  it('isSessionActive combina parse + expiração', () => {
    const valid = encodeSession(sampleSession(2000));
    const expired = encodeSession(sampleSession(1000));
    assert.equal(isSessionActive(valid, 1500), true);
    assert.equal(isSessionActive(valid, 2000), false);
    assert.equal(isSessionActive(expired, 1500), false);
    assert.equal(isSessionActive('lixo', 1500), false);
    assert.equal(isSessionActive(undefined, 1500), false);
  });
});

describe('PAY-7b · validação de login', () => {
  it('aceita email/senha plausíveis', () => {
    assert.equal(validateLoginInput('a@b.com', 'senha123'), null);
  });

  it('rejeita entradas inválidas', () => {
    assert.ok(validateLoginInput('', 'x'));
    assert.ok(validateLoginInput('sem-arroba', 'x'));
    assert.ok(validateLoginInput('a@b.com', ''));
    assert.ok(validateLoginInput(null, 'x'));
    assert.ok(validateLoginInput('a@b.com', undefined));
    assert.ok(validateLoginInput(42, 'x'));
  });
});

describe('PAY-7b · buildSession', () => {
  it('extrai apenas campos conhecidos e aplica expiração', () => {
    const s = buildSession(
      'tok',
      { id: 'u1', email: 'e@x.com', role: 'gestor', place_id: 'p1', name: 'N', campo_extra: 'ignorado' } as never,
      1000,
    );
    assert.equal(s.exp, 1000 + SESSION_MAX_AGE_S);
    assert.equal(s.model.role, 'gestor');
    assert.equal((s.model as unknown as Record<string, unknown>).campo_extra, undefined);
  });

  it('place_id vazio vira undefined (usuário não vinculado)', () => {
    const s = buildSession('tok', { id: 'u1', email: 'e@x.com', place_id: '' }, 1000);
    assert.equal(s.model.place_id, undefined);
  });
});

describe('PAY-7b · redirect sanitizado', () => {
  it('aceita paths internos', () => {
    assert.equal(safeNextPath('/pagamentos'), '/pagamentos');
    assert.equal(safeNextPath('/pagamentos/orders'), '/pagamentos/orders');
  });

  it('rejeita URLs externas e protocol-relative', () => {
    assert.equal(safeNextPath('https://evil.com'), '/pagamentos');
    assert.equal(safeNextPath('//evil.com'), '/pagamentos');
    assert.equal(safeNextPath(null), '/pagamentos');
    assert.equal(safeNextPath(undefined), '/pagamentos');
  });
});
