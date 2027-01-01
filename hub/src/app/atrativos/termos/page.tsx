import type { Metadata } from 'next';

import { LegalPage } from '@/components/atrativos/LegalPage';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';
import { RESEARCH_PARTNER, TRIOVIA_CNPJ, TRIOVIA_LEGAL_NAME } from '@/lib/legal-identity';
import { LEGAL_I18N } from '@/lib/legal-i18n';
import { privacyContactEmail } from '@/lib/privacy-contact';

/**
 * Termos de uso do app do turista "Atrativos do Jalapão" (#268).
 *
 * A Play Store pede uma URL pública de Termos de Serviço, específica do app.
 * O texto separa os dois papéis do produto: a parte informativa gratuita
 * (`/atrativos`) e a conta da estadia (`/conta/<token>`, folio), em que quem
 * vende/presta é o atrativo/operador e a plataforma só registra e facilita
 * o acerto. Decisão registrada em `docs/product/TERMOS-FOLIO-DECISAO.md`.
 * O contato reaproveita `PRIVACY_CONTACT_EMAIL`.
 */
export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  // O layout de /atrativos acrescenta o sufixo com o nome do site.
  const { title, description } = LEGAL_I18N[currentAtrativosLang()].terms;
  return { title, description };
}

export default function TermosPage() {
  const lang = currentAtrativosLang();
  return (
    <LegalPage
      doc={LEGAL_I18N[lang].terms}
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
