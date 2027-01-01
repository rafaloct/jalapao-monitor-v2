import { Fragment, type ReactNode } from 'react';
import { interpolate } from '@/lib/atrativos-i18n';

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_|\[[^\]]+\]\([^)\s]+\))/g;

/**
 * Texto de dicionário com marcação mínima, para a frase inteira caber numa
 * chave só e cada idioma ter a própria ordem: `**negrito**`, `` `código` ``,
 * `_ênfase_` e `[link](/rota)`. Os textos são do repositório, nunca do
 * usuário; valores interpolados entram como texto puro.
 */
export function Rich({
  text,
  values,
  linkClassName = 'font-semibold text-jalapao-primaryDeep underline',
}: {
  text: string;
  values?: Record<string, string | number>;
  linkClassName?: string;
}) {
  const fill = (s: string) => (values ? interpolate(s, values) : s);
  return (
    <>
      {text.split(TOKEN).map((part, i): ReactNode => {
        if (!part) return null;
        if (part.startsWith('**')) return <strong key={i}>{fill(part.slice(2, -2))}</strong>;
        if (part.startsWith('`'))
          return (
            <code key={i} className="rounded bg-jalapao-ground px-1 py-0.5 text-[0.9em] text-jalapao-text">
              {fill(part.slice(1, -1))}
            </code>
          );
        const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (link) {
          const href = fill(link[2]);
          return (
            <a key={i} href={href} className={linkClassName} {...(href.startsWith('http') ? { rel: 'noopener' } : {})}>
              {fill(link[1])}
            </a>
          );
        }
        if (part.length > 2 && part.startsWith('_') && part.endsWith('_')) return <em key={i}>{fill(part.slice(1, -1))}</em>;
        return <Fragment key={i}>{fill(part)}</Fragment>;
      })}
    </>
  );
}
