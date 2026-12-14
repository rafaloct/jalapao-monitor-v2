'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

/**
 * PAY-7b — login email/senha contra a collection `users` do PocketBase.
 * O POST vai para a API route server-side (o browser nunca fala direto com
 * o PB para autenticação — o token volta em cookie httpOnly).
 */
function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.error === 'string' ? data.error : 'Falha no login.');
        return;
      }
      const next = params.get('next') ?? '/pagamentos';
      router.push(next.startsWith('/') && !next.startsWith('//') ? next : '/pagamentos');
      router.refresh();
    } catch {
      setError('Sem conexão com o servidor.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-stone-100 px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rounded-2xl border-2 border-stone-900 bg-white p-6 shadow-[4px_4px_0px_#1c1917] space-y-4"
      >
        <div>
          <h1 className="text-xl font-bold text-stone-900">Jalapão Monitor</h1>
          <p className="text-sm text-stone-600">Acesso restrito: gestão e coordenação</p>
          {params.get('motivo') === 'papel' && (
            <p role="alert" className="mt-2 text-sm font-medium text-red-700">
              Esta conta não tem acesso ao painel. Entre com uma conta de gestão ou coordenação.
            </p>
          )}
        </div>

        <label className="block text-sm font-medium text-stone-800">
          E-mail
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border-2 border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          />
        </label>

        <label className="block text-sm font-medium text-stone-800">
          Senha
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border-2 border-stone-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          />
        </label>

        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-emerald-800 py-2.5 text-sm font-bold uppercase tracking-wide text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
