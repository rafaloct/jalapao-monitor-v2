import Link from 'next/link';
import { ATRATIVOS_I18N } from '@/lib/atrativos-i18n';
import { currentAtrativosLang } from '@/lib/atrativos-lang-server';

/**
 * Aviso neutro: vale tanto para id inexistente quanto para local sem
 * publicação autorizada (governança comunitária). Não revela qual é o caso.
 */
export default function AtrativoNaoEncontrado() {
  const t = ATRATIVOS_I18N[currentAtrativosLang()].notFound;
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
      <h1 className="font-display text-3xl font-bold text-jalapao-text">{t.title}</h1>
      <p className="mt-3 text-base text-jalapao-textMuted">{t.body}</p>
      <Link href="/atrativos" className="btn-primary mt-6">
        {t.cta}
      </Link>
    </div>
  );
}
