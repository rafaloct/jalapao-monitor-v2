import type { Metadata, Viewport } from 'next';

/**
 * Política de privacidade do app do turista "Atrativos do Jalapão" (#268).
 *
 * A Play Store exige uma URL pública. O texto descreve só o que as páginas
 * /atrativos fazem hoje no código (§8 de docs/product/PLAY_STORE_LISTING.md):
 * sem cadastro, sem login, sem análise de uso, sem publicidade.
 *
 * O contato vem de `PRIVACY_CONTACT_EMAIL` (variável do serviço), para não
 * fixar no código um e-mail que o mantenedor ainda vai definir.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Política de privacidade · Atrativos do Jalapão',
  description:
    'Como o app e as páginas Atrativos do Jalapão tratam dados: sem cadastro, sem login, sem análise de uso e sem publicidade.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#9C4A1E',
};

/** Data da última revisão do texto (mudar junto com o texto). */
const REVISED_AT = '14 de dezembro de 2026';

function contactEmail(): string | null {
  const raw = (process.env.PRIVACY_CONTACT_EMAIL ?? '').trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw) ? raw : null;
}

export default function PrivacidadePage() {
  const email = contactEmail();
  return (
    <div className="flex min-h-screen flex-col bg-jalapao-ground text-jalapao-text">
      <header className="border-b border-jalapao-border bg-jalapao-surface">
        <div className="mx-auto flex max-w-3xl items-center px-4 py-3 sm:px-6">
          <a
            href="/atrativos"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg font-display text-lg font-bold text-jalapao-primaryDeep"
          >
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-jalapao-primary" />
            Atrativos do Jalapão
          </a>
        </div>
      </header>

      <main id="conteudo" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="font-display text-3xl font-bold">Política de privacidade</h1>
        <p className="mt-2 text-sm text-jalapao-textMuted">Última revisão: {REVISED_AT}.</p>

        <div className="mt-6 space-y-6 text-base leading-relaxed">
          <section>
            <h2 className="font-display text-xl font-semibold">A quem esta política se aplica</h2>
            <p className="mt-2">
              Ao app Android <strong>Atrativos do Jalapão</strong> e às páginas públicas de atrativos deste
              site (endereços que começam com <code>/atrativos</code>). O app abre essas mesmas páginas, sem
              barra de endereço. O responsável é o projeto Jalapão Monitor, pesquisa de extensão da UFT, FAPT
              e SEPLAN sobre o fluxo turístico e o Plano de Manejo do Território do Jalapão.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">O que não coletamos</h2>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>Não há cadastro, conta, login nem formulário.</li>
              <li>Não pedimos nome, e-mail, telefone, documento, fotos nem contatos.</li>
              <li>Não enviamos sua localização para nenhum servidor.</li>
              <li>Não usamos ferramentas de análise de uso, rastreamento ou publicidade.</li>
              <li>Não vendemos nem compartilhamos dados com terceiros para publicidade.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">O que o app e as páginas fazem</h2>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                Mostram a situação de cada atrativo. A cada minuto, a página pede ao servidor a situação
                atualizada. O pedido não leva nenhum dado seu, e a resposta traz só números somados por
                atrativo.
              </li>
              <li>
                As fotos dos atrativos vêm do servidor do próprio projeto. As fontes de letra são servidas por
                este site.
              </li>
              <li>
                Se você escolher outro idioma, o site guarda essa escolha em um cookie no seu aparelho
                (<code>atrativos-lang</code>), só para lembrar o idioma.
              </li>
              <li>
                Para mostrar uma página de aviso quando não há internet, o app guarda essa página no seu
                aparelho. Ela não contém dados seus.
              </li>
              <li>
                <strong>Localização, só se você pedir.</strong> O botão &quot;Perto de mim&quot; pede ao aparelho a
                sua localização para ordenar os atrativos, pousadas e restaurantes pela distância. O cálculo é
                feito no próprio aparelho: a localização não é enviada ao nosso servidor nem guardada. Sem
                tocar no botão, nada é pedido; você pode negar ou retirar a permissão a qualquer momento nas
                configurações do aparelho.
              </li>
              <li>
                Os mapas são desenhados com imagens dos servidores do OpenStreetMap e da CARTO. Para entregar
                essas imagens, eles recebem o endereço IP do aparelho e a área do mapa que está na tela (não a
                sua localização). Cada um tem a própria política de privacidade.
              </li>
              <li>
                O botão &quot;Abrir no Google Maps&quot; leva ao Google Maps, que tem a própria política de
                privacidade. O Google só recebe algo se você tocar nele.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">Dados técnicos de acesso</h2>
            <p className="mt-2">
              Como em qualquer site, o servidor recebe a cada acesso o endereço IP e dados técnicos do aparelho
              e do navegador, para entregar a página, proteger o serviço contra abuso e corrigir falhas. Esses
              dados não são usados para identificar quem visita e não são compartilhados para publicidade.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">Segurança</h2>
            <p className="mt-2">Toda comunicação entre o app e o servidor é criptografada (HTTPS).</p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">Seus direitos</h2>
            <p className="mt-2">
              Como o app não guarda dados pessoais seus, não há conta a excluir. Você pode apagar o cookie de
              idioma e a página de aviso limpando os dados deste site no navegador. Para dúvidas
              ou pedidos com base na Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018),
              {email ? (
                <>
                  {' '}
                  escreva para{' '}
                  <a className="font-semibold text-jalapao-primaryDeep underline" href={`mailto:${email}`}>
                    {email}
                  </a>
                  .
                </>
              ) : (
                <> fale com a coordenação do projeto Jalapão Monitor.</>
              )}
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">Mudanças nesta política</h2>
            <p className="mt-2">
              Se o app passar a tratar outros dados, esta página será atualizada antes, com nova data de
              revisão.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
