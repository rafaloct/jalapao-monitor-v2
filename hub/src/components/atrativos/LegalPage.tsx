import { Rich } from '@/components/Rich';
import { atrativosLocale, interpolate, type AtrativosLang } from '@/lib/atrativos-i18n';
import { LEGAL_I18N, LEGAL_REVISED_AT, type LegalDocument } from '@/lib/legal-i18n';

/** Documento legal no idioma da página. Cabeçalho, rodapé e <main> vêm do layout de /atrativos. */
export function LegalPage({
  doc,
  lang,
  values,
}: {
  doc: LegalDocument;
  lang: AtrativosLang;
  values: Record<string, string>;
}) {
  const t = LEGAL_I18N[lang];
  const date = new Intl.DateTimeFormat(atrativosLocale(lang), { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${LEGAL_REVISED_AT}T00:00:00Z`),
  );
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold">{doc.title}</h1>
      <p className="mt-2 text-sm text-jalapao-textMuted">
        {interpolate(t.revised, { date })}
        {lang !== 'pt' && ` ${t.translationNote}`}
      </p>
      <div className="mt-6 space-y-6 text-base leading-relaxed">
        {doc.sections.map((section) => (
          <section key={section.title}>
            <h2 className="font-display text-xl font-semibold">{section.title}</h2>
            {section.body.map((block, i) =>
              typeof block === 'string' ? (
                <p key={i} className="mt-2">
                  <Rich text={block} values={values} />
                </p>
              ) : (
                <ul key={i} className="mt-2 list-disc space-y-1 pl-6">
                  {block.map((item) => (
                    <li key={item}>
                      <Rich text={item} values={values} />
                    </li>
                  ))}
                </ul>
              ),
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
