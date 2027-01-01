'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AtrativosLanguageToggle, useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { SITE_I18N, type SiteDictionary } from '@/lib/site-i18n';

type LoginError = 'badCredentials' | 'badCode' | 'codeNotSent' | 'failed' | 'noServer';

/** Falha de login pelo status HTTP da rota; a tela escolhe o texto do idioma. */
function loginError(status: number, onCode: boolean): LoginError {
  if (status === 401) return onCode ? 'badCode' : 'badCredentials';
  return status === 502 && !onCode ? 'codeNotSent' : 'failed';
}

function errorText(t: SiteDictionary, error: LoginError): string {
  return error === 'noServer' ? t.common.noServer : t.login[error];
}

/**
 * PAY-7b — login email/senha contra a collection `users` do PocketBase.
 * O POST vai para a API route server-side (o browser nunca fala direto com
 * o PB para autenticação — o token volta em cookie httpOnly).
 */
function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const dict = SITE_I18N[useAtrativosLang().lang];
  const t = dict.login;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // LGPD-8: desafio MFA devolvido pelo login (papel privilegiado).
  const [mfa, setMfa] = useState<{ mfaId: string; otpId: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<LoginError | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = mfa
        ? await fetch('/api/auth/login/mfa', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ otpId: mfa.otpId, code, mfaId: mfa.mfaId }),
          })
        : await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
          });
      if (!res.ok) {
        setError(loginError(res.status, mfa !== null));
        if (mfa) setMfa(null);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (data.mfaRequired && typeof data.mfaId === 'string' && typeof data.otpId === 'string') {
        setMfa({ mfaId: data.mfaId, otpId: data.otpId });
        setCode('');
        return;
      }
      const next = params.get('next') ?? '/painel';
      router.push(next.startsWith('/') && !next.startsWith('//') ? next : '/painel');
      router.refresh();
    } catch {
      setError('noServer');
    } finally {
      setBusy(false);
    }
  }

  const wrongRole = params.get('motivo') === 'papel';

  return (
    <>
      <main
        id="conteudo-principal"
        className="flex min-h-screen flex-col bg-jalapao-ground px-4 pb-10 pt-8 text-jalapao-text"
      >
        <div className="mx-auto flex w-full max-w-sm flex-wrap items-center justify-between gap-3">
          <Link href="/" className="text-sm font-semibold text-jalapao-primaryDeep hover:underline">
            {dict.common.backHome}
          </Link>
          <AtrativosLanguageToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <form
            onSubmit={onSubmit}
            aria-labelledby="login-titulo"
            className="w-full max-w-sm space-y-4 rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 shadow-sm"
          >
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                Jalapão Monitor
              </p>
              <h1 id="login-titulo" className="mt-1 font-display text-2xl font-bold">
                {t.title}
              </h1>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                {t.lead}
              </p>
              {wrongRole && (
                <p role="alert" className="mt-3 rounded-xl bg-jalapao-warnBg p-3 text-sm font-medium text-jalapao-warn">
                  {t.wrongRole}
                </p>
              )}
            </div>

            <label className="block text-sm font-medium">
              {t.email}
              <input
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-jalapao-borderStrong bg-jalapao-surface px-3 text-base focus:border-jalapao-primaryDeep focus:outline-none focus:ring-2 focus:ring-jalapao-primary/40"
              />
            </label>

            <label className="block text-sm font-medium">
              {t.password}
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-jalapao-borderStrong bg-jalapao-surface px-3 text-base focus:border-jalapao-primaryDeep focus:outline-none focus:ring-2 focus:ring-jalapao-primary/40"
              />
            </label>

            {mfa && (
              <label className="block text-sm font-medium">
                {t.code}
                <input
                  type="text"
                  required
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="mt-1 min-h-[48px] w-full rounded-xl border border-jalapao-borderStrong bg-jalapao-surface px-3 text-base focus:border-jalapao-primaryDeep focus:outline-none focus:ring-2 focus:ring-jalapao-primary/40"
                />
              </label>
            )}

            {error && (
              <p role="alert" className="rounded-xl bg-jalapao-dangerBg p-3 text-sm font-medium text-jalapao-danger">
                {errorText(dict, error)}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white transition hover:underline disabled:opacity-60"
            >
              {busy ? t.submitting : mfa ? t.submitCode : t.submit}
            </button>

            <p className="text-xs text-jalapao-textMuted">
              {t.fieldNote}{' '}
              <Link href="/baixar" className="font-semibold text-jalapao-primaryDeep underline">
                {t.seeApp}
              </Link>
            </p>
          </form>
        </div>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
