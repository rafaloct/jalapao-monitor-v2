import type { PublicPhoto } from '@/lib/contrib/store';
import { CONTRIB_I18N } from '@/lib/contrib/i18n';
import type { AtrativosLang } from '@/lib/atrativos-i18n';
import { dateBRTStr, fmtTimeBRT, todayBRT } from '@/lib/tz';
import { ReportPhoto } from './ReportPhoto';
import { SendPhoto } from './SendPhoto';

function whenLabel(iso: string | null, t: (typeof CONTRIB_I18N)['pt'], lang: AtrativosLang): string {
  if (!iso) return '';
  const d = new Date(iso);
  const day = dateBRTStr(d);
  const today = todayBRT();
  const yesterday = dateBRTStr(new Date(Date.now() - 86400000));
  const prefix =
    day === today
      ? t.today
      : day === yesterday
        ? t.yesterday
        : d.toLocaleDateString(lang === 'pt' ? 'pt-BR' : lang, { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
  return `${prefix} · ${fmtTimeBRT(d)}`;
}

/** Fotos recentes aprovadas + envio sem login (tela T1 do Figma). */
export function RecentPhotos({
  photos,
  placeId,
  placeName,
  siteKey,
  lang,
}: {
  photos: PublicPhoto[];
  placeId: string;
  placeName: string;
  siteKey: string | null;
  lang: AtrativosLang;
}) {
  const t = CONTRIB_I18N[lang];
  if (photos.length === 0 && !siteKey) return null;
  const sourceLabel = { posto: t.sourcePosto, colaborador: t.sourceColaborador, visitante: t.sourceVisitante } as const;
  return (
    <section aria-labelledby="fotos-recentes" className="space-y-4 rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 sm:p-6">
      <h2 id="fotos-recentes" className="font-display text-xl font-bold text-jalapao-text">
        {t.galleryTitle}
      </h2>
      {photos.length === 0 ? (
        <p className="text-jalapao-textMuted">{t.galleryEmpty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p) => (
            <li key={p.id} className="relative overflow-hidden rounded-2xl bg-jalapao-terra">
              <a href={p.url} target="_blank" rel="noopener" className="block aspect-[4/5]">
                {/* eslint-disable-next-line @next/next/no-img-element -- arquivo do PocketBase com thumb */}
                <img src={p.thumbUrl} alt={p.caption || `${sourceLabel[p.source]} · ${placeName}`} loading="lazy" className="h-full w-full object-cover" />
              </a>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 pt-8">
                <p className="text-xs font-semibold text-white">{sourceLabel[p.source]}</p>
                <p className="text-xs text-white/90">{whenLabel(p.capturedAt, t, lang)}</p>
                <p className="pointer-events-auto">
                  <ReportPhoto id={p.id} label={t.report} done={t.reported} />
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {siteKey && (
        <div className="space-y-2">
          <SendPhoto placeId={placeId} placeName={placeName} siteKey={siteKey} lang={lang} />
          <p className="text-sm text-jalapao-textMuted">{t.sendNote}</p>
        </div>
      )}
    </section>
  );
}
