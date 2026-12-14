import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { encodeSession } from '../src/lib/auth';
import { painelAccess, proxyTargetPath, rewriteForPainel } from '../src/lib/painel-access';

const NOW = 1_800_000_000;
function cookie(role: string | undefined, exp = NOW + 3600): string {
  return encodeSession({ token: 'tok.en.value', exp, model: { id: 'u1', email: 'a@b.c', role } });
}

describe('painel: quem entra', () => {
  it('sem sessão ou sessão vencida → login', () => {
    assert.equal(painelAccess(undefined, NOW).kind, 'login');
    assert.equal(painelAccess('lixo', NOW).kind, 'login');
    assert.equal(painelAccess(cookie('coordenador', NOW - 1), NOW).kind, 'login');
  });
  it('papéis de gestão entram; os demais não', () => {
    for (const r of ['gestor', 'gerente', 'coordenador', 'admin']) assert.equal(painelAccess(cookie(r), NOW).kind, 'ok', r);
    for (const r of ['operador', 'pesquisador', 'turista', 'agencia_guia', undefined]) assert.equal(painelAccess(cookie(r), NOW).kind, 'papel', String(r));
  });
});

describe('proxy /api/pb: só leitura de registros', () => {
  it('aceita lista e registro', () => {
    assert.equal(proxyTargetPath(['api', 'collections', 'visits', 'records'], '?filter=x&page=2'), '/api/collections/visits/records?filter=x&page=2');
    assert.equal(proxyTargetPath(['api', 'collections', 'place_visits', 'records', 'abc123'], ''), '/api/collections/place_visits/records/abc123');
  });
  it('recusa admin, auth, coleções de sistema e caminhos tortos', () => {
    for (const seg of [
      ['api', 'collections', '_superusers', 'records'],
      ['api', 'collections', 'users', 'auth-with-password'],
      ['api', 'backups'],
      ['api', 'settings'],
      ['api', 'collections', 'visits', 'records', '..', 'x'],
      ['api', 'collections', 'Visits', 'records'],
    ]) assert.equal(proxyTargetPath(seg, ''), null, seg.join('/'));
  });
});

describe('reescrita no navegador', () => {
  const PB = 'https://pb.exemplo';
  it('só dentro do painel e só para registros', () => {
    assert.equal(
      rewriteForPainel(`${PB}/api/collections/visits/records?x=1`, PB, 'https://hub.exemplo', '/painel'),
      'https://hub.exemplo/api/pb/api/collections/visits/records?x=1',
    );
    assert.equal(rewriteForPainel(`${PB}/api/collections/visits/records`, PB, 'https://hub', '/tv'), `${PB}/api/collections/visits/records`);
    assert.equal(rewriteForPainel(`${PB}/api/files/x/y.png`, PB + '/', 'https://hub', '/painel'), `${PB}/api/files/x/y.png`);
  });
});
