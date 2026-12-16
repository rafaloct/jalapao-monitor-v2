import type { Metadata } from 'next';
import Link from 'next/link';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { apkDownloadUrl } from '@/lib/portal';

export const metadata: Metadata = {
  title: 'Baixar o app do posto — Jalapão Monitor',
  description:
    'App Android para quem trabalha em atrativo, pousada ou restaurante: roteiro de instalação, atualização e vinculação da conta do posto.',
};

// O link do APK vem do ambiente (APP_APK_URL), lido a cada pedido.
export const dynamic = 'force-dynamic';

const DAILY_STEPS: { title: string; body: string }[] = [
  {
    title: 'Escolha o seu posto',
    body:
      'Na primeira abertura o app lista os locais ativos. Toque no local onde você está hoje. Fervedouro abre a fila (fila → água → concluído); cachoeira e outros atrativos abrem o contador; pousada, restaurante, fazenda e chácaras abrem as reservas.',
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
            Para quem trabalha num atrativo, pousada ou restaurante do Jalapão e para a coordenação
            ou gestor do atrativo que instala e atualiza os tablets.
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
                O arquivo oficial do app é entregue pela coordenação do projeto. Os tablets da frota
                recebem a atualização pelo Headwind MDM (com um toque em Instalar na tela); para um
                aparelho novo, fale com a coordenação.
              </p>
            )}
          </section>

          <section aria-labelledby="roteiro-instalacao" className="mt-6 space-y-3">
            <div>
              <h2 id="roteiro-instalacao" className="font-display text-2xl font-bold">
                Roteiro de instalação e atualização
              </h2>
              <p className="mt-1 text-sm text-jalapao-textMuted">
                Para a coordenação ou gestor do atrativo, sempre <strong>num horário sem fila</strong>{' '}
                (fora do turno, com sinal estável e bateria carregada).
              </p>
            </div>

            <ol className="space-y-3">
              <li className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
                <h3 className="font-display text-lg font-bold">
                  1. Confira 0 pendências antes de instalar
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-jalapao-textMuted">
                  <li>
                    <strong>A partir da versão 2.4.0:</strong> abra a{' '}
                    <Link
                      href="/painel#aba-tablets"
                      className="font-semibold text-jalapao-primaryDeep underline"
                    >
                      aba Tablets do /painel
                    </Link>{' '}
                    e confirme que o tablet tem <strong>0 pendências</strong> e último aviso recente.
                  </li>
                  <li>
                    <strong>Sem acesso à aba Tablets:</strong> confira o selo no topo do app no próprio
                    tablet. Só instale ou atualize com o selo em <strong>&ldquo;Sync OK&rdquo;</strong>.
                    Se mostrar pendências, conecte à internet, toque no selo para enviar e espere zerar.
                  </li>
                  <li>
                    Se houver pendências que não sobem, <strong>pare e avise a coordenação</strong>.
                  </li>
                </ul>
              </li>

              <li className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
                <h3 className="font-display text-lg font-bold">
                  2. Instale ou atualize por um dos dois caminhos
                </h3>
                <div className="mt-2 space-y-3 text-sm text-jalapao-textMuted">
                  <div>
                    <p className="font-semibold text-jalapao-text">Pelo Headwind MDM (sem cabo)</p>
                    <p className="mt-0.5">
                      A coordenação libera a versão nova na configuração do tablet no MDM. Quando o
                      aviso aparecer no aparelho, toque em <strong>Instalar</strong> (os tablets não são{' '}
                      <em>device owner</em>, então pedem esse toque). Se o Play Protect pedir
                      verificação, toque em <strong>Mais detalhes</strong> →{' '}
                      <strong>Instalar sem análise</strong>.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-jalapao-text">Pelo cabo USB (adb)</p>
                    <p className="mt-0.5">
                      Com o APK oficial da release assinada, rode{' '}
                      <code className="rounded bg-jalapao-ground px-1.5 py-0.5 text-xs text-jalapao-text">
                        adb install -r jalapao-monitor.apk
                      </code>{' '}
                      para atualizar por cima.{' '}
                      <strong>Nunca desinstale o app nem limpe os dados</strong> — isso apaga
                      registros locais e exige reconfigurar o tablet.
                    </p>
                  </div>
                </div>
              </li>

              <li className="rounded-2xl border border-jalapao-warn/30 bg-jalapao-warnBg p-5">
                <h3 className="font-display text-lg font-bold text-jalapao-warn">
                  3. Voltar de versão não funciona
                </h3>
                <p className="mt-1 text-sm text-jalapao-text">
                  O Android não instala uma versão mais antiga por cima de uma mais nova, e desinstalar
                  apaga dados do aparelho. Se uma versão apresentar problema, a saída é publicar e
                  instalar uma <strong>versão mais nova</strong> com a correção.
                </p>
              </li>

              <li className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
                <h3 className="font-display text-lg font-bold">
                  4. Vincule a conta posto-NN e confira no painel
                </h3>
                <p className="mt-1 text-sm text-jalapao-textMuted">
                  A configuração inicial pede apenas o ID do tablet e o local — ela não vincula a
                  conta de posto sozinha. Na tela de escolha do local, toque no crachá{' '}
                  <strong>&ldquo;Conta do posto&rdquo;</strong>, entre com a conta{' '}
                  <strong>posto-NN</strong> entregue pela coordenação e toque em{' '}
                  <strong>VINCULAR</strong>. O tablet guarda o acesso com segurança e renova sozinho;
                  quem opera o turno não precisa saber a senha (nunca compartilhe senhas em chat ou
                  papel). Em seguida, confirme na{' '}
                  <Link
                    href="/painel#aba-tablets"
                    className="font-semibold text-jalapao-primaryDeep underline"
                  >
                    aba Tablets do /painel
                  </Link>{' '}
                  que o tablet voltou listado com a conta <strong>posto-NN</strong> vinculada,{' '}
                  <strong>0 pendências</strong> e situação <strong>Em dia</strong>.
                </p>
              </li>
            </ol>
          </section>

          <section aria-labelledby="uso-diario" className="mt-8 space-y-3">
            <h2 id="uso-diario" className="font-display text-2xl font-bold">
              Uso no turno
            </h2>
            <ol className="space-y-3">
              {DAILY_STEPS.map((s, i) => (
                <li key={s.title} className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5">
                  <h3 className="font-display text-lg font-bold">
                    {i + 1}. {s.title}
                  </h3>
                  <p className="mt-1 text-sm text-jalapao-textMuted">{s.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <p className="mt-6 text-sm text-jalapao-textMuted">
            Um tablet por posto: dois aparelhos registrando o mesmo local podem duplicar grupos.
          </p>
        </div>
      </main>
      <InstitutionalFooter variant="compact" showTeam={false} />
    </>
  );
}
