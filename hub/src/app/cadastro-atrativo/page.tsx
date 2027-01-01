'use client';

/**
 * Autocadastro do atrativo (AUT-1) — página da campanha de captação.
 *
 * Dono entra com Google (OAuth2 do PocketBase, quando o provedor estiver
 * habilitado) ou cria conta e-mail/senha, reivindica o perfil que já está
 * no guia ou cadastra um novo e assume a alimentação depois da
 * verificação mínima da equipe. Sem conta Mercado Pago própria, cai no
 * checkout acumulado TrioVia (repasse 7/15/30 dias).
 */

import { AtrativosLanguageToggle, useAtrativosLang } from '@/components/atrativos/AtrativosLang';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { atrativosLocale, interpolate } from '@/lib/atrativos-i18n';
import { PAYOUT_TERMS, payoutFeePercent } from '@/lib/autocadastro';
import { SITE_I18N, type SiteDictionary } from '@/lib/site-i18n';
import Link from 'next/link';
import { useState } from 'react';
import PocketBase from 'pocketbase';

const PLACE_TYPES = [
  'fervedouro',
  'cachoeira',
  'praia_fluvial',
  'pousada',
  'restaurante',
  'fazenda',
  'loja',
  'atrativo_cultural',
] as const;
const ROLES = ['proprietario', 'gerente', 'familia', 'outro'] as const;

type Message = 'googleOk' | 'googleUnavailable' | 'accountOk' | 'success' | 'noServer' | keyof SiteDictionary['signup']['errors'];

function messageText(dict: SiteDictionary, msg: Message): string {
  if (msg === 'noServer') return dict.common.noServer;
  if (msg === 'googleOk' || msg === 'googleUnavailable' || msg === 'accountOk' || msg === 'success') {
    return dict.signup[msg];
  }
  return dict.signup.errors[msg];
}

/** Resposta de `/api/autocadastro` → chave do dicionário (código do campo ou status). */
function signupError(data: { code?: unknown; error?: unknown }, status: number): Message {
  const errors = SITE_I18N.pt.signup.errors;
  for (const code of [data.code, data.error]) {
    if (typeof code === 'string' && code in errors) return code as Message;
  }
  return status === 429 ? 'tooMany' : 'failed';
}

const PB_URL = process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090';

export default function CadastroAtrativoPage() {
  const { lang, t: base } = useAtrativosLang();
  const dict = SITE_I18N[lang];
  const t = dict.signup;
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'create_new' | 'claim_existing'>('create_new');
  const [placeId, setPlaceId] = useState('');
  const [placeName, setPlaceName] = useState('');
  const [placeType, setPlaceType] = useState('fervedouro');
  const [municipality, setMunicipality] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [declaredRole, setDeclaredRole] = useState('proprietario');
  const [payoutTermDays, setPayoutTermDays] = useState(30);
  const [declares, setDeclares] = useState(false);
  const [msg, setMsg] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);

  async function entrarComGoogle() {
    setBusy(true);
    setMsg(null);
    try {
      const pb = new PocketBase(PB_URL);
      pb.autoCancellation(false);
      const auth = await pb.collection('users').authWithOAuth2({ provider: 'google' });
      setToken(pb.authStore.token);
      setOwnerName(String((auth.record as { name?: unknown }).name ?? ''));
      setMsg('googleOk');
    } catch {
      setMsg('googleUnavailable');
    } finally {
      setBusy(false);
    }
  }

  async function criarConta(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/autocadastro/conta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name: ownerName }),
      });
      if (!res.ok) {
        setMsg(res.status === 429 ? 'tooMany' : password.length < 8 ? 'invalidAccount' : 'accountFailed');
        return;
      }
      setToken('cookie');
      setMsg('accountOk');
    } catch {
      setMsg('noServer');
    } finally {
      setBusy(false);
    }
  }

  async function enviarCadastro(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/autocadastro', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && token !== 'cookie' ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          mode,
          placeId,
          placeName,
          placeType,
          municipality,
          ownerName,
          whatsapp,
          declaredRole,
          payoutTermDays,
          declaresResponsibility: declares,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(signupError(data, res.status));
        return;
      }
      setMsg('success');
    } catch {
      setMsg('noServer');
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full rounded-lg border border-stone-300 px-3 py-2';
  return (
    <div className="flex min-h-screen flex-col">
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="text-sm font-semibold text-jalapao-primaryDeep hover:underline">
          {dict.common.backHome}
        </Link>
        <AtrativosLanguageToggle />
      </div>
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <p className="mt-2 text-stone-600">
        {t.lead}
      </p>

      {!token ? (
        <section className="mt-6 space-y-4">
          <button
            type="button"
            onClick={entrarComGoogle}
            disabled={busy}
            className="w-full rounded-lg bg-jalapao-primaryDeep px-4 py-3 font-semibold text-white disabled:opacity-50"
          >
            {t.google}
          </button>
          <form onSubmit={criarConta} className="space-y-3">
            <input className={input} type="email" required aria-label={t.email} placeholder={t.email} value={email} onChange={(e) => setEmail(e.target.value)} />
            <input className={input} type="password" required minLength={8} aria-label={t.password} placeholder={t.password} value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="submit" disabled={busy} className="w-full rounded-lg border border-stone-400 px-4 py-3 font-semibold disabled:opacity-50">
              {t.createAccount}
            </button>
          </form>
        </section>
      ) : (
        <form onSubmit={enviarCadastro} className="mt-6 space-y-3">
          <select className={input} aria-label={t.mode} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="create_new">{t.modeNew}</option>
            <option value="claim_existing">{t.modeClaim}</option>
          </select>
          {mode === 'claim_existing' ? (
            <input className={input} aria-label={t.placeCode} placeholder={t.placeCode} value={placeId} onChange={(e) => setPlaceId(e.target.value)} />
          ) : (
            <>
              <input className={input} required aria-label={t.placeName} placeholder={t.placeName} value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
              <select className={input} aria-label={t.placeType} value={placeType} onChange={(e) => setPlaceType(e.target.value)}>
                {PLACE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {base.placeType[type].singular}
                  </option>
                ))}
              </select>
              <input className={input} required aria-label={t.municipality} placeholder={t.municipality} value={municipality} onChange={(e) => setMunicipality(e.target.value)} />
            </>
          )}
          <input className={input} required aria-label={t.ownerName} placeholder={t.ownerName} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          <input className={input} required aria-label={t.whatsapp} placeholder={t.whatsapp} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
          <select className={input} aria-label={t.role} value={declaredRole} onChange={(e) => setDeclaredRole(e.target.value)}>
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {t.roles[role]}
              </option>
            ))}
          </select>
          <select className={input} aria-label={t.payout} value={payoutTermDays} onChange={(e) => setPayoutTermDays(Number(e.target.value))}>
            {[...PAYOUT_TERMS].reverse().map((days) => (
              <option key={days} value={days}>
                {interpolate(t.payoutOption, {
                  days,
                  fee: new Intl.NumberFormat(atrativosLocale(lang), {
                    style: 'percent',
                    maximumFractionDigits: 2,
                  }).format(payoutFeePercent(days) / 100),
                })}
              </option>
            ))}
          </select>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={declares} onChange={(e) => setDeclares(e.target.checked)} />
            {t.declaration}
          </label>
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-jalapao-primaryDeep px-4 py-3 font-semibold text-white disabled:opacity-50">
            {t.submit}
          </button>
        </form>
      )}
      {msg && (
        <p role="status" className="mt-4 rounded-lg bg-stone-100 px-3 py-2 text-sm">
          {messageText(dict, msg)}
        </p>
      )}
    </main>
    <InstitutionalFooter variant="compact" showTeam={false} />
    </div>
  );
}
