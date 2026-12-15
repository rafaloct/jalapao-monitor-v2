'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { OUTBOX_EVENT, OUTBOX_MAX_AGE_MS, outboxList, outboxRemove, sendPhoto, turnstileToken } from '@/lib/contrib/client';
import { CONTRIB_I18N } from '@/lib/contrib/i18n';
import type { AtrativosLang } from '@/lib/atrativos-i18n';

/**
 * Fila de fotos guardadas sem sinal: tenta de novo ao abrir qualquer página
 * de /atrativos e quando a internet volta. Recusa definitiva sai da fila.
 */
export function ContribOutbox({ siteKey, lang }: { siteKey: string; lang: AtrativosLang }) {
  const t = CONTRIB_I18N[lang];
  const [count, setCount] = useState(0);
  const busy = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => setCount((await outboxList()).length), []);

  const flush = useCallback(async () => {
    if (busy.current || !navigator.onLine || !box.current) return;
    busy.current = true;
    try {
      for (const item of await outboxList()) {
        if (Date.now() - item.createdAt > OUTBOX_MAX_AGE_MS) {
          await outboxRemove(item.id);
          continue;
        }
        let token: string;
        try {
          token = await turnstileToken(siteKey, box.current, lang);
        } catch {
          break;
        }
        const r = await sendPhoto(item.meta, item.blob, token);
        if (r.kind === 'retry') break;
        await outboxRemove(item.id);
      }
    } finally {
      busy.current = false;
      await refresh();
    }
  }, [siteKey, lang, refresh]);

  useEffect(() => {
    void refresh().then(flush);
    const onChange = () => void refresh();
    window.addEventListener('online', flush);
    window.addEventListener(OUTBOX_EVENT, onChange);
    return () => {
      window.removeEventListener('online', flush);
      window.removeEventListener(OUTBOX_EVENT, onChange);
    };
  }, [flush, refresh]);

  return (
    <div>
      <div ref={box} />
      {count > 0 && (
        <div className="border-b border-jalapao-info bg-jalapao-infoBg">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm sm:px-6">
            <span>
              {count} {t.outbox}
            </span>
            <button type="button" onClick={() => void flush()} className="min-h-[40px] rounded-lg px-3 font-semibold text-jalapao-info underline">
              {t.retry}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
