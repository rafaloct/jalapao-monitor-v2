import type { Metadata, Viewport } from 'next';

import { privacyContactEmail } from '@/lib/privacy-contact';

/**
 * Política de privacidade do app do turista "Atrativos do Jalapão" (#268).
 *
 * A Play Store exige uma URL pública. O texto descreve só o que as páginas
 * /atrativos fazem hoje no código (§8 de docs/product/PLAY_STORE_LISTING.md):
 * sem cadastro, sem login, sem análise de uso, sem publicidade.
 *
 * Contato: padrão público adm@triovia.org, sobrescrevível por
 * `PRIVACY_CONTACT_EMAIL` no serviço (ver lib/privacy-contact).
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
const REVISED_AT = '19 de dezembro de 2026';

export default function PrivacidadePage() {
  const email = privacyContactEmail();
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
              barra de endereço. A plataforma é mantida pela ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA
              LTDA (TRIOVIA), CNPJ 70.750.195/0001-72. Na relação com o turista, o atrativo é o controlador
              dos dados da visita e a TrioVia trata esses dados em nome dele; a TrioVia é controladora dos
              dados da plataforma. Encarregado de proteção de dados: Rafael, pelo e-mail de contato abaixo.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">O que não coletamos</h2>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>Não há cadastro, conta nem login.</li>
              <li>Não pedimos nome, e-mail, telefone, documento nem contatos.</li>
              <li>
                Sua localização não sai do aparelho, com uma exceção que você escolhe: ao enviar uma foto, se tocar em
                &quot;Confirmar que estou no local&quot; (veja abaixo).
              </li>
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
                Para funcionar sem internet, o app guarda no seu aparelho a página de aviso e as páginas de
                atrativos que você já visitou, atualizando-as quando a conexão volta. A situação exibida sem
                conexão pode estar desatualizada. Essas cópias não contêm dados pessoais seus e podem ser
                apagadas limpando os dados do app/navegador.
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
            <h2 className="font-display text-xl font-semibold">Se você enviar uma foto</h2>
            <p className="mt-2">
              Enviar foto é opcional e não exige cadastro. Quando você envia, o projeto recebe e guarda:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                a foto, refeita pelo servidor sem os dados ocultos do arquivo (EXIF: modelo do aparelho, coordenadas
                GPS etc.) e com rostos desfocados automaticamente;
              </li>
              <li>a legenda, se escrever uma, e a data em que a foto foi tirada;</li>
              <li>
                a distância até o atrativo, se você confirmar que está no local. A sua coordenada é usada só para
                esse cálculo e descartada; ela não é guardada nem publicada;
              </li>
              <li>
                um código aleatório do navegador, guardado só em forma embaralhada (hash), para limitar envios
                repetidos. Ele não identifica você.
              </li>
            </ul>
            <p className="mt-2">
              A foto passa por análise automática de conteúdo e de rostos (Google Cloud Vision) e por uma verificação
              anti-robô (Cloudflare Turnstile), serviços contratados pelo projeto. Depois, uma pessoa da coordenação ou
              da gestão do atrativo revisa. Só a foto aprovada aparece na página do atrativo, com a origem
              (&quot;Visitante&quot;) e a data, sob licença CC BY 4.0, e pode ser usada na pesquisa sobre o fluxo
              turístico. Fotos recusadas não são publicadas.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">Conta da estadia</h2>
            <p className="mt-2">
              Se o atrativo ou a pousada usa a conta unificada, a página <code>/conta/…</code> mostra os
              lançamentos da sua estadia identificados só pelo rótulo da unidade (quarto/mesa) — sem seu nome,
              telefone ou documento, e sem cadastro. O link é pessoal e temporário: ele expira no encerramento
              da conta ou no prazo informado pelo operador, e o servidor guarda apenas um verificador dele, não
              o link em si. Os registros de consumo e acerto são mantidos pelo tempo necessário à execução do
              serviço, à contabilidade do operador e às obrigações legais (LGPD, art. 7º, II e V); pedidos de
              refeição podem trazer observação curta sua (ex.: restrição alimentar), visível só à operação do
              local. Para acesso, correção ou dúvidas sobre esses dados, use o contato em &quot;Seus
              direitos&quot; — parte dos registros pode precisar ser mantida por obrigação legal ou fiscal do
              operador mesmo após o pedido.
            </p>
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
              Não há conta a excluir. Para retirar uma foto que você enviou, informe a data e o atrativo pelo contato
              abaixo. Você pode apagar o cookie de
              idioma e a página de aviso limpando os dados deste site no navegador. Para dúvidas
              ou pedidos com base na Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018),
              {' '}
              escreva para{' '}
              <a className="font-semibold text-jalapao-primaryDeep underline" href={`mailto:${email}`}>
                {email}
              </a>
              .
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
