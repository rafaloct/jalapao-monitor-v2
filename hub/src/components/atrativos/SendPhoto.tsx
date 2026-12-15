'use client';

import { useEffect, useRef, useState } from 'react';
import {
  outboxAdd,
  readCaptureDate,
  reduceImage,
  sendPhoto,
  turnstileToken,
  type PhotoMeta,
} from '@/lib/contrib/client';
import { CONTRIB_I18N, contribCodeMessage } from '@/lib/contrib/i18n';
import type { AtrativosLang } from '@/lib/atrativos-i18n';

type Step = 'closed' | 'form' | 'sending' | 'done' | 'queued' | 'rejected';
type Loc = { state: 'none' } | { state: 'locating' } | { state: 'ok'; lat: number; lng: number; acc: number };

/** Envio de foto do visitante, sem login (telas T2/T3 do Figma). */
export function SendPhoto({ placeId, placeName, siteKey, lang }: { placeId: string; placeName: string; siteKey: string; lang: AtrativosLang }) {
  const t = CONTRIB_I18N[lang];
  const [step, setStep] = useState<Step>('closed');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [consent, setConsent] = useState(false);
  const [loc, setLoc] = useState<Loc>({ state: 'none' });
  const [code, setCode] = useState<string | null>(null);
  const captchaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function reset() {
    setFile(null);
    setPreview(null);
    setCaption('');
    setConsent(false);
    setCode(null);
  }

  function pick(f: File | null) {
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  function locate() {
    if (!navigator.geolocation) return;
    setLoc({ state: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (p) => setLoc({ state: 'ok', lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
      () => setLoc({ state: 'none' }),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  }

  async function submit() {
    if (!file || !consent || !captchaRef.current) return;
    setStep('sending');
    const [blob, capturedAt] = await Promise.all([reduceImage(file), readCaptureDate(file)]);
    const meta: PhotoMeta = {
      place: placeId,
      caption: caption.trim(),
      capturedAt,
      lat: loc.state === 'ok' ? loc.lat : null,
      lng: loc.state === 'ok' ? loc.lng : null,
      acc: loc.state === 'ok' ? loc.acc : null,
    };
    if (!navigator.onLine) {
      await outboxAdd(meta, blob);
      setStep('queued');
      return;
    }
    let token: string;
    try {
      token = await turnstileToken(siteKey, captchaRef.current, lang);
    } catch {
      // Sem rede para o Turnstile: guarda e tenta depois.
      await outboxAdd(meta, blob);
      setStep('queued');
      return;
    }
    const r = await sendPhoto(meta, blob, token);
    if (r.kind === 'ok') setStep('done');
    else if (r.kind === 'retry') {
      await outboxAdd(meta, blob);
      setStep('queued');
    } else {
      setCode(r.code);
      setStep('rejected');
    }
  }

  const btn = 'inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-5 font-semibold';

  if (step === 'closed') {
    return (
      <button type="button" onClick={() => setStep('form')} className={`${btn} bg-jalapao-primaryDeep text-white`}>
        <span aria-hidden="true" className="mr-2">📷</span>
        {t.sendCta}
      </button>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="enviar-foto-titulo" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-jalapao-ground p-5 shadow-xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="enviar-foto-titulo" className="font-display text-xl font-bold text-jalapao-text">
            {t.formTitle} · {placeName}
          </h2>
          <button type="button" onClick={() => { reset(); setStep('closed'); }} className="min-h-[44px] rounded-lg px-3 text-sm font-semibold text-jalapao-primaryDeep">
            {t.close}
          </button>
        </div>

        {(step === 'form' || step === 'sending') && (
          <div className="mt-4 space-y-4">
            <input ref={inputRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:)
              <img src={preview} alt="" className="max-h-64 w-full rounded-2xl object-cover" />
            ) : null}
            <button type="button" onClick={() => inputRef.current?.click()} className={`${btn} border-2 border-jalapao-primaryDeep bg-jalapao-surface text-jalapao-primaryDeep`}>
              {file ? t.changePhoto : t.choosePhoto}
            </button>

            <div className="space-y-2 rounded-2xl border border-jalapao-border bg-jalapao-surface p-4 text-sm">
              {loc.state === 'ok' ? (
                <p className="text-jalapao-ok">✓ {t.locationOk}</p>
              ) : (
                <>
                  <button type="button" onClick={locate} disabled={loc.state === 'locating'} className="font-semibold text-jalapao-primaryDeep underline underline-offset-2">
                    {loc.state === 'locating' ? t.locating : t.useLocation}
                  </button>
                  <p className="text-jalapao-textMuted">{t.locationNone}</p>
                </>
              )}
              <p className="text-jalapao-textMuted">{t.facesNote}</p>
            </div>

            <label className="block text-sm font-semibold text-jalapao-textMuted">
              {t.captionLabel}
              <input
                type="text"
                maxLength={140}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-jalapao-border bg-jalapao-surface px-3 text-base font-normal text-jalapao-text"
              />
            </label>

            <label className="flex items-start gap-3 text-sm text-jalapao-text">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#9C4A1E]" />
              <span>{t.consent}</span>
            </label>

            <div ref={captchaRef} />

            <button
              type="button"
              onClick={submit}
              disabled={!file || !consent || step === 'sending'}
              className={`${btn} bg-jalapao-primaryDeep text-white disabled:opacity-50`}
            >
              {step === 'sending' ? t.sending : t.send}
            </button>
            <p className="text-xs text-jalapao-textMuted">{t.privacyNote}</p>
          </div>
        )}

        {step === 'done' && (
          <div className="mt-4 rounded-2xl border border-jalapao-ok bg-jalapao-okBg p-4">
            <p className="font-display text-lg font-bold text-jalapao-ok">{t.doneTitle}</p>
            <p className="mt-1 text-sm">{t.doneBody}</p>
          </div>
        )}
        {step === 'queued' && (
          <div className="mt-4 rounded-2xl border border-jalapao-info bg-jalapao-infoBg p-4">
            <p className="font-display text-lg font-bold text-jalapao-info">{t.queuedTitle}</p>
            <p className="mt-1 text-sm">{t.queuedBody}</p>
          </div>
        )}
        {step === 'rejected' && (
          <div className="mt-4 space-y-3 rounded-2xl border border-jalapao-danger bg-jalapao-dangerBg p-4">
            <p className="font-display text-lg font-bold text-jalapao-danger">{t.rejectedTitle}</p>
            <p className="text-sm">{contribCodeMessage(t, code)}</p>
            <button type="button" onClick={() => { reset(); setStep('form'); }} className={`${btn} bg-jalapao-terra text-jalapao-primaryDeep`}>
              {t.chooseOther}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
