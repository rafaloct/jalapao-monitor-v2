import type { Metadata, Viewport } from 'next';

/**
 * Termos de uso do app do turista "Atrativos do Jalapão" (#268).
 *
 * A Play Store pede uma URL pública de Termos de Serviço, específica do app.
 * O texto descreve o serviço como ele é hoje: informativo, gratuito, sem
 * cadastro e sem venda. O contato reaproveita `PRIVACY_CONTACT_EMAIL`.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Termos de uso · Atrativos do Jalapão',
  description:
    'Condições de uso do app e das páginas Atrativos do Jalapão: serviço informativo e gratuito, sem cadastro.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#9C4A1E',
};

/** Data da última revisão do texto (mudar junto com o texto). */
const REVISED_AT = '15 de dezembro de 2026';

function contactEmail(): string | null {
  const raw = (process.env.PRIVACY_CONTACT_EMAIL ?? '').trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw) ? raw : null;
}

export default function TermosPage() {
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
        <h1 className="font-display text-3xl font-bold">Termos de uso</h1>
        <p className="mt-2 text-sm text-jalapao-textMuted">Última revisão: {REVISED_AT}.</p>

        <div className="mt-6 space-y-6 text-base leading-relaxed">
          <section>
            <h2 className="font-display text-xl font-semibold">1. O serviço</h2>
            <p className="mt-2">
              O app Android <strong>Atrativos do Jalapão</strong> e as páginas públicas deste site que começam
              com <code>/atrativos</code> mostram informações sobre os atrativos do Território do Jalapão
              (Tocantins): situação de movimento, melhores horários, como chegar e orientações de visita. O
              serviço é mantido pelo projeto Jalapão Monitor, pesquisa de extensão da UFT, FAPT e SEPLAN sobre o
              fluxo turístico e o Plano de Manejo do território. Ao usar o app, você concorda com estes termos.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">2. Uso gratuito e sem cadastro</h2>
            <p className="mt-2">
              O app é gratuito, não exige conta nem login e não vende ingressos, reservas ou qualquer produto. Enviar fotos é opcional.
              Valores, horários e regras de cada atrativo são definidos pelos responsáveis por ele e devem ser
              confirmados no local.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">3. Natureza das informações</h2>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                A situação de movimento vem de contagens feitas por monitores de campo e pode estar atrasada,
                incompleta ou indisponível, sobretudo onde não há internet.
              </li>
              <li>
                As informações servem para planejar a visita. Não substituem as orientações dos guias,
                condutores, monitores, proprietários e órgãos ambientais, nem a sinalização do local.
              </li>
              <li>
                Condições de estradas, rios, clima e acesso mudam sem aviso. Avalie sempre a segurança antes de
                se deslocar ou entrar na água.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">4. Uso responsável</h2>
            <p className="mt-2">Ao usar o app, você se compromete a:</p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>respeitar as regras de cada atrativo, as unidades de conservação e as comunidades locais;</li>
              <li>
                não tentar interferir no funcionamento do serviço, sobrecarregá-lo ou acessar áreas restritas;
              </li>
              <li>
                não copiar o conteúdo em massa para fins comerciais sem autorização da coordenação do projeto.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">5. Fotos enviadas por você</h2>
            <p className="mt-2">Ao enviar uma foto pelo app, você declara e concorda que:</p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>a foto é sua e foi tirada no dia, no atrativo indicado;</li>
              <li>
                não mostra pessoas em primeiro plano, crianças identificáveis, nudez, violência, propaganda, prints de
                tela ou qualquer conteúdo ilegal ou ofensivo;
              </li>
              <li>
                licencia a foto sob a{' '}
                <a className="font-semibold text-jalapao-primaryDeep underline" href="https://creativecommons.org/licenses/by/4.0/deed.pt-br" rel="noopener">
                  Creative Commons Atribuição 4.0 (CC BY 4.0)
                </a>
                : ela pode ser publicada no app e reutilizada, inclusive pela pesquisa, com crédito ao projeto Jalapão
                Monitor;
              </li>
              <li>
                a foto passa por filtros automáticos e por revisão humana; o projeto pode recusar, ocultar ou retirar
                qualquer foto a qualquer momento, sem aviso, e não é obrigado a publicar nenhuma;
              </li>
              <li>há limite de envios por dia, e envios abusivos podem ser bloqueados.</li>
            </ul>
            <p className="mt-2">
              Qualquer pessoa pode denunciar uma foto publicada; ela fica oculta até nova revisão. Para retirar uma foto
              sua, use o contato do item 10.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">6. Disponibilidade e responsabilidade</h2>
            <p className="mt-2">
              O serviço é oferecido como está, sem garantia de funcionamento contínuo. Podemos alterar,
              suspender ou encerrar recursos a qualquer momento. Na extensão permitida pela lei, o projeto não
              responde por decisões tomadas só com base nas informações do app nem por danos decorrentes de
              falhas, atrasos ou indisponibilidade. Nada nestes termos limita direitos garantidos pelo Código de
              Defesa do Consumidor.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">7. Serviços de terceiros</h2>
            <p className="mt-2">
              Mapas (OpenStreetMap e CARTO) e o botão &quot;Abrir no Google Maps&quot; usam serviços de
              terceiros, com termos e políticas próprios. O envio de fotos usa a verificação anti-robô Cloudflare
              Turnstile e a análise automática Google Cloud Vision, contratadas pelo projeto.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">8. Privacidade</h2>
            <p className="mt-2">
              O tratamento de dados está descrito na{' '}
              <a className="font-semibold text-jalapao-primaryDeep underline" href="/privacidade">
                Política de privacidade
              </a>
              , que faz parte destes termos.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">9. Mudanças e lei aplicável</h2>
            <p className="mt-2">
              Estes termos podem ser atualizados; a nova versão vale a partir da data de revisão indicada no
              topo. Aplica-se a lei brasileira.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold">10. Contato</h2>
            <p className="mt-2">
              {email ? (
                <>
                  Dúvidas sobre estes termos:{' '}
                  <a className="font-semibold text-jalapao-primaryDeep underline" href={`mailto:${email}`}>
                    {email}
                  </a>
                  .
                </>
              ) : (
                <>Dúvidas sobre estes termos: fale com a coordenação do projeto Jalapão Monitor.</>
              )}
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
