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

import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { useState } from 'react';
import PocketBase from 'pocketbase';

const PB_URL = process.env.NEXT_PUBLIC_PB_URL || 'http://localhost:8090';

export default function CadastroAtrativoPage() {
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
  const [msg, setMsg] = useState<string | null>(null);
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
      setMsg('Conta Google conectada. Agora conte qual é o seu atrativo.');
    } catch {
      setMsg('Login com Google ainda não está disponível aqui. Crie a conta com e-mail e senha abaixo.');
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(typeof data.error === 'string' ? data.error : 'Não foi possível criar a conta.');
        return;
      }
      setToken('cookie');
      setMsg('Conta criada. Agora conte qual é o seu atrativo.');
    } catch {
      setMsg('Sem conexão com o servidor. Tente de novo.');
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
        setMsg(typeof data.error === 'string' ? data.error : 'Não foi possível enviar o cadastro.');
        return;
      }
      setMsg(
        'Cadastro recebido e em verificação. A equipe confirma pelo seu WhatsApp e, aprovado, você recebe a chave de teste e assume a alimentação do perfil.',
      );
    } catch {
      setMsg('Sem conexão com o servidor. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full rounded-lg border border-stone-300 px-3 py-2';
  return (
    <div className="flex min-h-screen flex-col">
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
      <h1 className="text-2xl font-bold">Cadastre seu atrativo no Jalapão Monitor</h1>
      <p className="mt-2 text-stone-600">
        Reivindique o perfil que já está no guia ou cadastre um novo. Você alimenta fotos, horários
        e capacidade; o turista vê onde há vaga em vez de concentrar fila num lugar só. Sem conta
        Mercado Pago própria, o recebimento cai no checkout acumulado TrioVia, com repasse em 7, 15
        ou 30 dias.
      </p>

      {!token ? (
        <section className="mt-6 space-y-4">
          <button
            type="button"
            onClick={entrarComGoogle}
            disabled={busy}
            className="w-full rounded-lg bg-jalapao-primaryDeep px-4 py-3 font-semibold text-white disabled:opacity-50"
          >
            Entrar com Google
          </button>
          <form onSubmit={criarConta} className="space-y-3">
            <input className={input} type="email" required placeholder="Seu e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
            <input className={input} type="password" required minLength={8} placeholder="Crie uma senha (8+ caracteres)" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="submit" disabled={busy} className="w-full rounded-lg border border-stone-400 px-4 py-3 font-semibold disabled:opacity-50">
              Criar conta com e-mail
            </button>
          </form>
        </section>
      ) : (
        <form onSubmit={enviarCadastro} className="mt-6 space-y-3">
          <select className={input} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="create_new">Meu atrativo ainda não está no guia</option>
            <option value="claim_existing">Meu atrativo já está no guia (reivindicar perfil)</option>
          </select>
          {mode === 'claim_existing' ? (
            <input className={input} placeholder="Código do atrativo no guia" value={placeId} onChange={(e) => setPlaceId(e.target.value)} />
          ) : (
            <>
              <input className={input} required placeholder="Nome do atrativo" value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
              <select className={input} value={placeType} onChange={(e) => setPlaceType(e.target.value)}>
                <option value="fervedouro">Fervedouro</option>
                <option value="cachoeira">Cachoeira</option>
                <option value="praia_fluvial">Praia fluvial</option>
                <option value="pousada">Pousada</option>
                <option value="restaurante">Restaurante</option>
                <option value="fazenda">Fazenda</option>
                <option value="loja">Loja</option>
                <option value="atrativo_cultural">Atrativo cultural</option>
              </select>
              <input className={input} required placeholder="Município" value={municipality} onChange={(e) => setMunicipality(e.target.value)} />
            </>
          )}
          <input className={input} required placeholder="Seu nome completo" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
          <input className={input} required placeholder="WhatsApp com DDD" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
          <select className={input} value={declaredRole} onChange={(e) => setDeclaredRole(e.target.value)}>
            <option value="proprietario">Sou proprietário(a)</option>
            <option value="gerente">Sou gerente</option>
            <option value="familia">Sou da família proprietária</option>
            <option value="outro">Outro vínculo</option>
          </select>
          <select className={input} value={payoutTermDays} onChange={(e) => setPayoutTermDays(Number(e.target.value))}>
            <option value={30}>Receber em 30 dias (taxa 1%)</option>
            <option value={15}>Receber em 15 dias (taxa 1,75%)</option>
            <option value={7}>Receber em 7 dias (taxa 2,5%)</option>
          </select>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={declares} onChange={(e) => setDeclares(e.target.checked)} />
            Declaro que sou responsável por este atrativo e pelas informações do perfil.
          </label>
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-jalapao-primaryDeep px-4 py-3 font-semibold text-white disabled:opacity-50">
            Enviar cadastro para verificação
          </button>
        </form>
      )}
      {msg && <p className="mt-4 rounded-lg bg-stone-100 px-3 py-2 text-sm">{msg}</p>}
    </main>
    <InstitutionalFooter variant="compact" showTeam={false} />
    </div>
  );
}
