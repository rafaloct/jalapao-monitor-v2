import type { Metadata } from 'next';
import Link from 'next/link';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { apkDownloadUrl } from '@/lib/portal';

export const metadata: Metadata = {
  title: 'Baixar o app do posto — Jalapão Monitor',
  description:
    'App Android para quem trabalha em atrativo, pousada ou restaurante: fila, contagem, reservas e cobrança, funcionando sem sinal.',
};

// O link do APK vem do ambiente (APP_APK_URL), lido a cada pedido.
export const dynamic = 'force-dynamic';

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Baixe e instale',
    body:
      'Toque em "Baixar o app" e abra o arquivo. Se o Android pedir, permita instalar apps desta fonte só para esta instalação.',
  },
  {
    title: 'Vincule a conta do posto (uma vez)',
    body:
      'Na tela de escolha do local, toque no crachá "Conta do posto" e entre com a conta posto-NN que a coordenação entregou. O tablet renova o acesso sozinho depois disso; quem opera o turno não precisa saber a senha.',
  },
  {
    title: 'Escolha o seu posto',
    body:
      'Na primeira abertura o app lista os locais ativos. Toque no local onde você está hoje. Fervedouro abre a fila (fila → água → concluído); cachoeira e outros atrativos abrem o contador; pousada e restaurante abrem as reservas.',
  },
  {
    title: 'Trabalhe mesmo sem sinal',
    body:
      'Tudo fica guardado no tablet e sobe sozinho quando a internet volta. O aviso no topo da tela mostra "Sync OK" quando está tudo enviado, um número com "pend." (por exemplo "3 pend.") quando ainda há registros esperando sinal e "Offline" quando não há internet. Tocar no aviso tenta enviar na hora.',
  },
  {
    title: 'Funções do gestor',
    body:
      'O escudo no topo abre o Painel do Gestor (com login): ligar cobrança, catálogo, diárias e fechamento do dia. O operador do dia não precisa de login para registrar grupos.',
  },
];

export default function BaixarPage() {
  const apk = apkDownloadUrl(process.env.APP_APK_URL);
  const version = process.env.APP_APK_VERSION?.trim() || null;

  return (
    <>
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground text-jalapao-text">
        <div className="mx-auto max-w-3xl px-4 pb-14 pt-10 sm:px-6">
          <Link href="/" className="text-sm font-semibold text-jalapao-primaryDeep hover:underline">
            ← Início · trocar perfil
          </Link>
          <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">App do posto de campo</h1>
          <p className="mt-2 text-jalapao-textMuted">
            Para quem trabalha num atrativo, pousada ou restaurante do Jalapão. Tablet ou celular
            Android.
          </p>

          <section aria-labelledby="download" className="mt-6 rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
            <h2 id="download" className="font-display text-xl font-bold">Download</h2>
            {apk ? (
              <>
                <a
                  href={apk}
                  className="mt-3 inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
                >
                  Baixar o app (Android)
                </a>
                {version && <p className="mt-2 text-sm text-jalapao-textMuted">Versão {version}</p>}
              </>
            ) : (
              <p className="mt-2 text-sm">
                O arquivo do app é entregue pela coordenação do projeto. Os tablets da frota recebem as
                atualizações sozinhos; para um aparelho novo, fale com a coordenação.
              </p>
            )}
          </section>

          <ol className="mt-6 space-y-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
                <h3 className="font-display text-lg font-bold">
                  {i + 1}. {s.title}
                </h3>
                <p className="mt-1 text-sm text-jalapao-textMuted">{s.body}</p>
              </li>
            ))}
          </ol>

          <p className="mt-6 text-sm text-jalapao-textMuted">
            Um tablet por posto: dois aparelhos registrando o mesmo local podem duplicar grupos.
          </p>
        </div>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </>
  );
}
