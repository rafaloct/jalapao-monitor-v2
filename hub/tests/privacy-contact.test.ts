import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_PRIVACY_CONTACT_EMAIL, privacyContactEmail } from '../src/lib/privacy-contact';

describe('contato de privacidade (#268)', () => {
  it('sem env usa o padrão público', () => {
    assert.equal(privacyContactEmail(undefined), DEFAULT_PRIVACY_CONTACT_EMAIL);
    assert.equal(privacyContactEmail(''), DEFAULT_PRIVACY_CONTACT_EMAIL);
    assert.equal(privacyContactEmail('  '), DEFAULT_PRIVACY_CONTACT_EMAIL);
  });
  it('env inválida cai para o padrão, nunca some da página', () => {
    assert.equal(privacyContactEmail('não-é-email'), DEFAULT_PRIVACY_CONTACT_EMAIL);
    assert.equal(privacyContactEmail('a@b'), DEFAULT_PRIVACY_CONTACT_EMAIL);
  });
  it('env válida sobrescreve', () => {
    assert.equal(privacyContactEmail(' privacidade@exemplo.org '), 'privacidade@exemplo.org');
  });
});
