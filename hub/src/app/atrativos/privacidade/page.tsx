import type { Metadata } from 'next';

import { LegalPage } from '@/components/atrativos/LegalPage';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { RESEARCH_PARTNER, TRIOVIA_CNPJ, TRIOVIA_LEGAL_NAME } from '@/lib/legal-identity';
import { LEGAL_I18N } from '@/lib/legal-i18n';
import { privacyContactEmail } from '@/lib/privacy-contact';

/**
 * Política de privacidade do app do turista "Atrativos do Jalapão" (#268).
 *
 * A Play Store exige uma URL pública. O texto descreve só o que as páginas
 * /atrativos fazem hoje no código (§8 de docs/product/PLAY_STORE_LISTING.md):
 * sem cadastro, sem login, sem análise de uso, sem publicidade.
 *
 * Contato: padrão público adm@triovia.org, sobrescrevível por
 * `PRIVACY_CONTACT_EMAIL` no serviço (ver lib/privacy-contact).
 */
export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  // O layout de /atrativos acrescenta o sufixo com o nome do site.
  const { title, description } = LEGAL_I18N[currentAtrativosLang()].privacy;
  return { title, description };
}

export default function PrivacidadePage() {
  const lang = currentAtrativosLang();
  return (
    <LegalPage
      doc={LEGAL_I18N[lang].privacy}
      lang={lang}
      values={{
        legalName: TRIOVIA_LEGAL_NAME,
        cnpj: TRIOVIA_CNPJ,
        partner: RESEARCH_PARTNER,
        email: privacyContactEmail(),
      }}
    />
  );
}
