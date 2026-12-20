import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { InstitutionalFooter } from '@/components/InstitutionalFooter';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/legal-identity';

export const metadata: Metadata = {
  title: 'Participe do piloto 2027 — Jalapão Monitor',
  description:
    'Fila, reserva e caixa no mesmo tablet, funcionando mesmo sem sinal, com visibilidade pública para turistas, guias e gestão do território no Jalapão.',
  openGraph: {
    title: 'Participe do piloto 2027 — Jalapão Monitor',
    description:
      'Organize a fila, as reservas e o caixa no tablet do posto, sem precisar de internet o tempo todo, e deixe seu atrativo visível para quem planeja o roteiro.',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: '/captacao/09_fervedouro_og.jpg',
        width: 1200,
        height: 630,
        alt: 'Tablet do posto de fervedouro no Jalapão Monitor com fila de espera, grupo na água e selo Sync OK',
      },
    ],
  },
};

const PROBLEM_CARDS = [
  {
    title: 'Na fila do fervedouro',
    body: 'A ordem de chegada é controlada de memória, e o visitante não sabe quanto vai esperar.',
  },
  {
    title: 'Na pousada e no restaurante',
    body: 'A reserva chega pelo WhatsApp, o pedido é anotado à mão e o caixa fecha no caderno.',
  },
  {
    title: 'Na estrada',
    body: 'O guia troca informação por rádio e mensagem, e quem não tem essa rede chega no atrativo lotado.',
  },
  {
    title: 'No sinal',
    body: 'A internet cai, e qualquer sistema que dependa dela para no meio do dia.',
  },
];

const PILOT_STEPS = [
  {
    title: 'Conversa',
    body: 'A equipe visita o empreendimento e entende como a fila, a reserva e o caixa funcionam hoje.',
  },
  {
    title: 'Instalação',
    body: 'Um tablet por posto, com o app baixado pelo site e a conta do posto vinculada uma vez.',
  },
  {
    title: 'Uso no dia a dia',
    body: 'O app funciona sem internet e envia os registros quando o sinal volta.',
  },
  {
    title: 'Retorno',
    body: 'Fechamento do dia, histórico, ofertas para os guias e a vitrine pública do atrativo.',
  },
];

/**
 * Página pública e estática de captação para o piloto de 2027 (HUB-CAPT-01).
 * Sem formulário, sem cookie novo e sem chamada ao PocketBase.
 */
export default function ParticiparPage() {
  return (
    <>
      <main id="conteudo-principal" className="min-h-screen bg-jalapao-ground text-jalapao-text">
        {/* 1. Abertura */}
        <section
          id="abertura"
          aria-labelledby="abertura-titulo"
          className="bg-gradient-to-b from-jalapao-terra to-jalapao-ground"
        >
          <div className="mx-auto max-w-5xl px-4 pb-10 pt-10 sm:px-6 sm:pt-14">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-jalapao-primaryDeep hover:underline"
              >
                ← Início · trocar perfil
              </Link>
              <span className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                Piloto 2027 · Território do Jalapão
              </span>
            </div>

            <div className="mt-4 grid items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <h1
                  id="abertura-titulo"
                  className="font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl"
                >
                  Fila, reserva e caixa no mesmo tablet. E o seu atrativo visível para quem está decidindo o roteiro.
                </h1>
                <p className="mt-4 text-base leading-relaxed text-jalapao-textMuted sm:text-lg">
                  O Jalapão Monitor nasceu como projeto de pesquisa e extensão do NERUDS/UFT, com apoio da FAPT e da
                  SEPLAN. O piloto comercial é operado pela TrioVia (ANTRANPOTECH Soluções e Projetos Trio Via Ltda.,
                  CNPJ 70.750.195/0001-72). Ele ajuda quem opera atrativos, pousadas e restaurantes a organizar o dia, funciona sem sinal e devolve
                  informação útil para turistas, guias e gestão pública.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href="#participar"
                    className="inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
                  >
                    Quero participar do piloto
                  </a>
                  <a
                    href="#veja-funcionando"
                    className="inline-flex min-h-[48px] items-center rounded-full border border-jalapao-border bg-jalapao-surface px-5 text-sm font-semibold text-jalapao-text hover:border-jalapao-borderStrong"
                  >
                    Ver como funciona
                  </a>
                </div>
              </div>

              <div className="lg:col-span-6">
                <figure className="overflow-hidden rounded-2xl border border-jalapao-border bg-jalapao-surface p-2 shadow-sm">
                  <Image
                    src="/captacao/09_fervedouro_tablet.webp"
                    alt="Tela do aplicativo no tablet do Fervedouro Beija-Flor mostrando grupo na fila de espera, grupo na água com cronômetro e selo Sync OK"
                    width={1280}
                    height={800}
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="h-auto w-full rounded-xl"
                  />
                  <figcaption className="px-2 pb-1 pt-2 text-xs text-jalapao-textMuted">
                    Tablet do posto em funcionamento no fervedouro: fila organizada, cronômetro do ciclo e aviso Sync OK no topo.
                  </figcaption>
                </figure>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-5xl space-y-14 px-4 pb-16 pt-4 sm:px-6">
          {/* 2. O problema no dia a dia */}
          <section id="problema" aria-labelledby="problema-titulo">
            <h2 id="problema-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              Hoje, quase tudo é resolvido de boca, no WhatsApp e no papel.
            </h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2">
              {PROBLEM_CARDS.map((card) => (
                <li
                  key={card.title}
                  className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm"
                >
                  <h3 className="font-display text-lg font-bold text-jalapao-text">{card.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">{card.body}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* 3. Veja funcionando */}
          <section id="veja-funcionando" aria-labelledby="videos-titulo" className="space-y-8">
            <div>
              <h2 id="videos-titulo" className="font-display text-2xl font-bold sm:text-3xl">
                Dois minutos de operação, gravados nos tablets de campo.
              </h2>
              <p className="mt-2 text-sm text-jalapao-textMuted">
                Gravado em 16/12/2026 com dados de demonstração. Nenhum nome, documento ou telefone aparece.
              </p>
            </div>

            {/* Vídeo 1: o fervedouro */}
            <article
              aria-labelledby="video-fervedouro-titulo"
              className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm sm:p-6"
            >
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <div className="overflow-hidden rounded-xl border border-jalapao-border bg-black">
                    <video
                      controls
                      preload="none"
                      playsInline
                      poster="/captacao/poster_fervedouro.jpg"
                      aria-label="Vídeo 1: Um grupo do começo ao fim no fervedouro"
                      aria-describedby="video-fervedouro-descricao"
                      className="block aspect-[16/10] w-full"
                    >
                      <source src="/captacao/cenario_01_fervedouro.mp4" type="video/mp4" />
                      Seu navegador não conseguiu exibir o vídeo.
                    </video>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                    Vídeo 1 · O fervedouro
                  </p>
                  <h3 id="video-fervedouro-titulo" className="mt-1 font-display text-xl font-bold">
                    Um grupo do começo ao fim no fervedouro
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-jalapao-textMuted">
                    O posto registra o grupo, manda para a água e marca a saída. O tablet envia tudo ao servidor quando
                    há sinal.
                  </p>
                  <details id="video-fervedouro-descricao" className="mt-3 text-sm text-jalapao-textMuted">
                    <summary className="min-h-[44px] cursor-pointer font-semibold text-jalapao-primaryDeep">
                      Descrição do vídeo 1 (para quem não pode assistir)
                    </summary>
                    <p className="mt-2 leading-relaxed">
                      Na tela do tablet do fervedouro, o monitor registra um grupo com código curto, sem nome nem CPF.
                      O grupo aparece na fila de espera, depois entra na água com o cronômetro do ciclo visível e o
                      tablet avisa perto da troca. Ao sair, o monitor marca a conclusão e o selo Sync OK mostra que o
                      registro foi enviado ao servidor.
                    </p>
                    <p className="mt-2">
                      <a href="/captacao/cenario_01_fervedouro.mp4" className="font-semibold text-jalapao-primaryDeep underline">
                        Abrir o arquivo do vídeo 1
                      </a>{' '}
                      se o reprodutor não funcionar no seu aparelho.
                    </p>
                  </details>
                  <div className="mt-4">
                    <h4 className="text-sm font-bold text-jalapao-text">O que reparar</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-jalapao-textMuted">
                      <li>O grupo entra com um código curto, sem nome nem CPF.</li>
                      <li>O cronômetro do banho fica à vista, e o tablet avisa quando está perto da troca.</li>
                      <li>O selo Sync OK no topo mostra que nada ficou pendente.</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-6 border-t border-jalapao-border pt-5">
                <div className="grid gap-4 sm:grid-cols-12 sm:items-end">
                  <figure className="sm:col-span-5">
                    <Image
                      src="/captacao/09_fervedouro_tablet.webp"
                      alt="Registro feito no tablet do fervedouro com fila e grupo na água"
                      width={1280}
                      height={800}
                      sizes="(max-width: 640px) 100vw, 40vw"
                      className="h-auto w-full rounded-xl border border-jalapao-border"
                    />
                    <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                      1. Tablet do fervedouro registra o grupo no posto
                    </figcaption>
                  </figure>
                  <figure className="sm:col-span-2">
                    <Image
                      src="/captacao/10_guia_celular.webp"
                      alt="Visão do guia no celular mostrando situação ao vivo dos atrativos"
                      width={640}
                      height={1422}
                      sizes="(max-width: 640px) 50vw, 18vw"
                      className="mx-auto h-auto max-h-60 w-auto rounded-xl border border-jalapao-border"
                    />
                    <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                      2.{' '}
                      <Link href="/guia" className="font-semibold text-jalapao-primaryDeep underline">
                        Visão do guia
                      </Link>{' '}
                      no celular
                    </figcaption>
                  </figure>
                  <figure className="sm:col-span-5">
                    <Image
                      src="/captacao/11_telao_recortado.webp"
                      alt="Telão ao vivo exibindo ocupação, fila e mapa dos atrativos do Jalapão"
                      width={1280}
                      height={612}
                      sizes="(max-width: 640px) 100vw, 42vw"
                      className="h-auto w-full rounded-xl border border-jalapao-border"
                    />
                    <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                      3.{' '}
                      <Link href="/tv" className="font-semibold text-jalapao-primaryDeep underline">
                        Telão público
                      </Link>{' '}
                      em recepções e apoios
                    </figcaption>
                  </figure>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-jalapao-textMuted">
                  O mesmo registro feito no posto aparece para o guia e no telão, sem ninguém digitar de novo.
                </p>
              </div>
            </article>

            {/* Vídeo 2: o restaurante */}
            <article
              aria-labelledby="video-restaurante-titulo"
              className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm sm:p-6"
            >
              <div className="grid items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <div className="overflow-hidden rounded-xl border border-jalapao-border bg-black">
                    <video
                      controls
                      preload="none"
                      playsInline
                      poster="/captacao/poster_restaurante.jpg"
                      aria-label="Vídeo 2: Entrada, mesa e fechamento num restaurante"
                      aria-describedby="video-restaurante-descricao"
                      className="block aspect-[16/10] w-full"
                    >
                      <source src="/captacao/cenario_02_restaurante.mp4" type="video/mp4" />
                      Seu navegador não conseguiu exibir o vídeo.
                    </video>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-jalapao-primaryDeep">
                    Vídeo 2 · O restaurante e a pousada
                  </p>
                  <h3 id="video-restaurante-titulo" className="mt-1 font-display text-xl font-bold">
                    Entrada, mesa e fechamento num restaurante
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-jalapao-textMuted">
                    A equipe registra a chegada do grupo com um toque, acompanha quem está no local e fecha a conta com
                    recibo.
                  </p>
                  <details id="video-restaurante-descricao" className="mt-3 text-sm text-jalapao-textMuted">
                    <summary className="min-h-[44px] cursor-pointer font-semibold text-jalapao-primaryDeep">
                      Descrição do vídeo 2 (para quem não pode assistir)
                    </summary>
                    <p className="mt-2 leading-relaxed">
                      Na tela do tablet do restaurante, a equipe registra a chegada do grupo com um toque, sem pedir
                      nome. O painel mostra quantas pessoas estão no local e quantas vagas sobram. No fim, o check-out
                      fecha a conta e gera um recibo não fiscal; a cobrança é opcional.
                    </p>
                    <p className="mt-2">
                      <a href="/captacao/cenario_02_restaurante.mp4" className="font-semibold text-jalapao-primaryDeep underline">
                        Abrir o arquivo do vídeo 2
                      </a>{' '}
                      se o reprodutor não funcionar no seu aparelho.
                    </p>
                  </details>
                  <div className="mt-4">
                    <h4 className="text-sm font-bold text-jalapao-text">O que reparar</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-jalapao-textMuted">
                      <li>A entrada rápida não pede nome de ninguém.</li>
                      <li>O painel mostra quantas pessoas estão no local e quantas vagas sobram.</li>
                      <li>O check-out gera um recibo não fiscal, e a cobrança é opcional.</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-4 border-t border-jalapao-border pt-5 sm:grid-cols-2">
                <figure>
                  <Image
                    src="/captacao/13_restaurante_reserva.webp"
                    alt="Tela de reservas do dia num restaurante no aplicativo de campo"
                    width={1280}
                    height={800}
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                  <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                    Reserva agendada para o dia e opção de Entrada Rápida com um toque.
                  </figcaption>
                </figure>
                <figure>
                  <Image
                    src="/captacao/14_restaurante_nolocal.webp"
                    alt="Tela com grupo no local exibindo botões de cobrança opcional e check-out"
                    width={1280}
                    height={800}
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                  <figcaption className="mt-1.5 text-xs text-jalapao-textMuted">
                    Grupo no local com contagem de vagas livres, cobrança opcional e check-out.
                  </figcaption>
                </figure>
              </div>
            </article>
          </section>

          {/* 4. O que cada um ganha */}
          <section id="ganhos" aria-labelledby="ganhos-titulo">
            <h2 id="ganhos-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              O que cada um ganha
            </h2>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">Atrativos e fervedouros</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  Fila organizada por ordem de chegada, senha impressa para o visitante acompanhar a vez pelo celular e o
                  limite de pessoas por ciclo sempre à vista.
                </p>
                <div className="mt-4 pt-1">
                  <Image
                    src="/captacao/09_fervedouro_tablet.webp"
                    alt="Captura do aplicativo de campo no fervedouro"
                    width={1280}
                    height={800}
                    sizes="(max-width: 768px) 100vw, 45vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">Pousadas e restaurantes</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  Reservas, entrada rápida, comanda e fechamento do dia no mesmo aparelho, com recibo impresso. Pelo aviso
                  do dia, o comércio divulga ofertas para os guias.
                </p>
                <div className="mt-4 pt-1">
                  <Image
                    src="/captacao/14_restaurante_nolocal.webp"
                    alt="Captura da tela de atendimento de pousada e restaurante"
                    width={1280}
                    height={800}
                    sizes="(max-width: 768px) 100vw, 45vw"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">Guias e agências</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  Uma lista curta com as maiores filas primeiro, atualizada a cada minuto, para montar o roteiro antes de
                  perder o sinal.
                </p>
                <div className="mt-4 flex justify-center pt-1">
                  <Image
                    src="/captacao/10_guia_celular.webp"
                    alt="Captura da visão do guia no celular"
                    width={640}
                    height={1422}
                    sizes="(max-width: 768px) 60vw, 240px"
                    className="h-auto max-h-72 w-auto rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm">
                <h3 className="font-display text-lg font-bold">Visitantes</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  Saber onde há espaço agora, sem cadastro e sem login.
                </p>
                <div className="mt-4 flex justify-center pt-1">
                  <Image
                    src="/captacao/07_atrativos_celular.webp"
                    alt="Captura da página Atrativos agora no celular"
                    width={640}
                    height={1422}
                    sizes="(max-width: 768px) 60vw, 240px"
                    className="h-auto max-h-72 w-auto rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>

              <article className="flex flex-col rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm md:col-span-2">
                <h3 className="font-display text-lg font-bold">Gestores e órgãos públicos</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">
                  Um painel com o fluxo real de cada posto, a situação de cada tablet e a marca de quando um posto não estava
                  medindo, para comparar com os limites de visitação.
                </p>
                <div className="mt-4 pt-1">
                  <Image
                    src="/captacao/16_painel_tablets_recortado.webp"
                    alt="Aba Tablets do painel da coordenação mostrando tablets ativos, pendências zeradas e último envio"
                    width={1280}
                    height={473}
                    sizes="(max-width: 1024px) 100vw, 900px"
                    className="h-auto w-full rounded-xl border border-jalapao-border"
                  />
                </div>
              </article>
            </div>
          </section>

          {/* 5. Privacidade e respeito às comunidades */}
          <section
            id="privacidade"
            aria-labelledby="privacidade-titulo"
            className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-6 shadow-sm sm:p-8"
          >
            <h2 id="privacidade-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              Contamos grupos, não pessoas.
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              <li className="rounded-xl bg-jalapao-ground p-4 text-sm text-jalapao-textMuted">
                <strong className="text-jalapao-text">Sem dados pessoais no atrativo:</strong> o app registra quantidade,
                horário e cidade de origem declarada. Não pede nome, documento nem telefone do turista.
              </li>
              <li className="rounded-xl bg-jalapao-ground p-4 text-sm text-jalapao-textMuted">
                <strong className="text-jalapao-text">Páginas públicas só com números somados:</strong> ninguém vê quem
                esteve onde.
              </li>
              <li className="rounded-xl bg-jalapao-ground p-4 text-sm text-jalapao-textMuted">
                <strong className="text-jalapao-text">Reserva de pousada e restaurante:</strong> o nome do responsável e
                um telefone opcional ficam só no estabelecimento e nunca aparecem no site.
              </li>
              <li className="rounded-xl bg-jalapao-ground p-4 text-sm text-jalapao-textMuted">
                <strong className="text-jalapao-text">Comunidades tradicionais decidem:</strong> um local de comunidade só
                aparece no mapa público com a aprovação da própria comunidade.
              </li>
              <li className="rounded-xl bg-jalapao-ground p-4 text-sm text-jalapao-textMuted">
                <strong className="text-jalapao-text">CADASTUR não é exigência:</strong> associações quilombolas e
                condutores locais participam sem CADASTUR, como garante a IN SECTUR-TO nº 002/2022.
              </li>
              <li className="rounded-xl bg-jalapao-ground p-4 text-sm text-jalapao-textMuted">
                <strong className="text-jalapao-text">Adesão voluntária:</strong> participa quem quer, e o que vai para o
                site é só o que o responsável declarou e a equipe conferiu.
              </li>
            </ul>
            <p className="mt-4 text-xs text-jalapao-textMuted">
              Leia também a{' '}
              <Link href={PRIVACY_PATH} className="font-semibold text-jalapao-primaryDeep underline">
                Política de privacidade
              </Link>{' '}
              e os{' '}
              <Link href={TERMS_PATH} className="font-semibold text-jalapao-primaryDeep underline">
                Termos de uso
              </Link>
              .
            </p>
          </section>

          {/* 6. Como funciona o piloto de 2027 */}
          <section id="piloto" aria-labelledby="piloto-titulo" className="space-y-5">
            <div>
              <h2 id="piloto-titulo" className="font-display text-2xl font-bold sm:text-3xl">
                Começamos com poucos lugares, bem acompanhados.
              </h2>
            </div>

            <ol className="grid gap-4 sm:grid-cols-2">
              {PILOT_STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 shadow-sm"
                >
                  <span className="text-xs font-bold uppercase tracking-wide text-jalapao-primaryDeep">
                    Etapa {index + 1}
                  </span>
                  <h3 className="mt-1 font-display text-lg font-bold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-jalapao-textMuted">{step.body}</p>
                </li>
              ))}
            </ol>

            <div className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 text-sm leading-relaxed text-jalapao-textMuted">
              <strong className="text-jalapao-text">Quem a equipe procura primeiro:</strong> de 2 a 3 empreendimentos
              para a alta temporada de 2027, de preferência com fervedouro, pousada e restaurante no mesmo lugar.
              Atrativos só com fervedouro e pousadas sem fervedouro também podem participar.
            </div>

            <div className="rounded-2xl border border-jalapao-border bg-jalapao-surface p-5 text-sm leading-relaxed text-jalapao-textMuted">
              <strong className="text-jalapao-text">Piloto comercial, com saída combinada:</strong> o piloto é uma
              relação comercial com a TrioVia (CNPJ 70.750.195/0001-72), não um teste gratuito sem prazo. Antes de
              começar, combinamos por escrito o período do piloto, o que entra nele e como qualquer uma das partes
              encerra a participação — sem ficar preso ao sistema. As condições comerciais são apresentadas na
              conversa, caso a caso; esta página não publica preço.
            </div>
          </section>

          {/* 7. Chamada final */}
          <section
            id="participar"
            aria-labelledby="chamada-final-titulo"
            className="rounded-2xl border border-jalapao-primary/30 bg-gradient-to-br from-jalapao-terra to-jalapao-surface p-6 shadow-sm sm:p-8"
          >
            <h2 id="chamada-final-titulo" className="font-display text-2xl font-bold sm:text-3xl">
              Quer o seu atrativo no piloto?
            </h2>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-jalapao-textMuted">
              Fale com a equipe. A conversa é sem compromisso, e a decisão de participar é sua.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href="/cadastro-atrativo"
                className="inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
              >
                Cadastrar meu atrativo →
              </Link>
              <a
                href="https://wa.me/5563920038724?text=Ol%C3%A1%2C%20quero%20participar%20do%20piloto%20do%20Jalap%C3%A3o%20Monitor."
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center rounded-full bg-jalapao-primaryDeep px-6 font-semibold text-white hover:underline"
              >
                Quero participar pelo WhatsApp →
              </a>
              <a
                href="mailto:adm@triovia.org?subject=Piloto%20Jalap%C3%A3o%20Monitor%202027"
                className="inline-flex min-h-[48px] items-center rounded-full border border-jalapao-borderStrong bg-jalapao-surface px-5 text-sm font-semibold text-jalapao-primaryDeep hover:underline"
              >
                Enviar e-mail · adm@triovia.org
              </a>
              <Link
                href="/atrativos"
                className="inline-flex min-h-[48px] items-center rounded-full border border-jalapao-border bg-jalapao-surface px-5 text-sm font-semibold text-jalapao-text hover:border-jalapao-borderStrong"
              >
                Ver atrativos agora
              </Link>
            </div>
            <p className="mt-4 text-xs text-jalapao-textMuted">
              Atendimento direto da equipe: WhatsApp{' '}
              <strong className="text-jalapao-text">(63) 9 2003-8724</strong> e e-mail{' '}
              <strong className="text-jalapao-text">adm@triovia.org</strong>. A ficha de adesão online está em
              preparação.
            </p>
          </section>
        </div>
      </main>
      <InstitutionalFooter variant="compact" />
    </>
  );
}
