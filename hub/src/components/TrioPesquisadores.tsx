import type { AtrativosLang } from '@/lib/atrativos-i18n';
import { TRIO_PESQUISADORES, TRIO_SECTION_I18N } from '@/lib/trio-pesquisadores';

export interface TrioPesquisadoresProps {
  lang: AtrativosLang;
}

/**
 * Seção do trio de pesquisadores inspirada nos cartões do Portal NERUDS
 * (avatar circular à esquerda, coluna tipográfica limpa à direita e link
 * direto ao Currículo Lattes oficial), adaptada à paleta do Hub.
 */
export function TrioPesquisadores({ lang }: TrioPesquisadoresProps) {
  const t = TRIO_SECTION_I18N[lang];
  return (
    <section id="trio-pesquisadores" aria-labelledby="trio-pesquisadores-titulo" className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
          {t.eyebrow}
        </p>
        <h2
          id="trio-pesquisadores-titulo"
          className="mt-1 font-display text-2xl font-bold text-jalapao-text sm:text-3xl"
        >
          {t.title}
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-jalapao-textMuted sm:text-base">
          {t.lead}
        </p>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TRIO_PESQUISADORES.map((p) => (
          <li
            key={p.id}
            className="flex items-start gap-4 rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm"
          >
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-jalapao-primary/25 bg-jalapao-terra font-display text-base font-bold text-jalapao-primaryDeep"
            >
              {p.iniciais}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-base font-bold leading-snug text-jalapao-text">
                {p.nome}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                {p.resumo[lang]}
              </p>
              <a
                href={p.lattesUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${t.lattesAriaPrefix} ${p.nome}`}
                className="mt-2 inline-flex min-h-[44px] items-center text-sm font-semibold text-jalapao-primaryDeep underline underline-offset-4 hover:text-jalapao-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jalapao-primaryDeep"
              >
                {t.lattesLabel}
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
