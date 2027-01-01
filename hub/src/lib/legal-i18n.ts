/**
 * Política de privacidade e termos de uso do app do turista (#268), só
 * servidor. Marcação de `components/Rich.tsx`.
 *
 * O texto em português é o original; EN/ES são tradução dele, seção por
 * seção (tests/i18n-completude.test.ts confere a estrutura). Ao mudar o
 * original, mudar junto as traduções e `LEGAL_REVISED_AT`.
 */
import type { AtrativosLang } from './atrativos-i18n';

/** Data da última revisão do texto original. */
export const LEGAL_REVISED_AT = '2026-12-19';

export interface LegalDocument {
  title: string;
  description: string;
  /** `string` = parágrafo; `string[]` = lista. */
  sections: { title: string; body: (string | string[])[] }[];
}

export interface LegalDictionary {
  revised: string;
  translationNote: string;
  privacy: LegalDocument;
  terms: LegalDocument;
}

export const LEGAL_I18N: Record<AtrativosLang, LegalDictionary> = {
  pt: {
  revised: 'Última revisão: {date}.',
  translationNote: 'Texto original em português.',
  privacy: {
    title: 'Política de privacidade',
    description:
      'Como o app e as páginas Atrativos do Jalapão tratam dados: sem cadastro, sem login, sem análise de uso e sem publicidade.',
    sections: [
      {
        title: 'A quem esta política se aplica',
        body: [
          'Ao app Android **Atrativos do Jalapão** e às páginas públicas de atrativos deste site (endereços que começam com `/atrativos`). O app abre essas mesmas páginas, sem barra de endereço. A responsável pela plataforma é a {legalName} (TrioVia), CNPJ {cnpj}. A {partner} é parceira de pesquisa do projeto Jalapão Monitor. Na relação com o turista, o atrativo é o controlador dos dados da visita e a TrioVia trata esses dados em nome dele; a TrioVia é controladora dos dados da plataforma. Encarregado de proteção de dados: Rafael, pelo e-mail de contato abaixo.',
        ],
      },
      {
        title: 'O que não coletamos',
        body: [
          [
            'Não há cadastro, conta nem login.',
            'Não pedimos nome, e-mail, telefone, documento nem contatos.',
            'Sua localização não sai do aparelho, com uma exceção que você escolhe: ao enviar uma foto, se tocar em "Confirmar que estou no local" (veja abaixo).',
            'Não usamos ferramentas de análise de uso, rastreamento ou publicidade.',
            'Não vendemos nem compartilhamos dados com terceiros para publicidade.',
          ],
        ],
      },
      {
        title: 'O que o app e as páginas fazem',
        body: [
          [
            'Mostram a situação de cada atrativo. A cada minuto, a página pede ao servidor a situação atualizada. O pedido não leva nenhum dado seu, e a resposta traz só números somados por atrativo.',
            'As fotos dos atrativos vêm do servidor do próprio projeto. As fontes de letra são servidas por este site.',
            'Se você escolher outro idioma, o site guarda essa escolha em um cookie no seu aparelho (`atrativos-lang`), só para lembrar o idioma.',
            'Para funcionar sem internet, o app guarda no seu aparelho a página de aviso e as páginas de atrativos que você já visitou, atualizando-as quando a conexão volta. A situação exibida sem conexão pode estar desatualizada. Essas cópias não contêm dados pessoais seus e podem ser apagadas limpando os dados do app/navegador.',
            '**Localização, só se você pedir.** O botão "Perto de mim" pede ao aparelho a sua localização para ordenar os atrativos, pousadas e restaurantes pela distância. O cálculo é feito no próprio aparelho: a localização não é enviada ao nosso servidor nem guardada. Sem tocar no botão, nada é pedido; você pode negar ou retirar a permissão a qualquer momento nas configurações do aparelho.',
            'Os mapas são desenhados com imagens dos servidores do OpenStreetMap e da CARTO. Para entregar essas imagens, eles recebem o endereço IP do aparelho e a área do mapa que está na tela (não a sua localização). Cada um tem a própria política de privacidade.',
            'O botão "Abrir no Google Maps" leva ao Google Maps, que tem a própria política de privacidade. O Google só recebe algo se você tocar nele.',
          ],
        ],
      },
      {
        title: 'Se você enviar uma foto',
        body: [
          'Enviar foto é opcional e não exige cadastro. Quando você envia, o projeto recebe e guarda:',
          [
            'a foto, refeita pelo servidor sem os dados ocultos do arquivo (EXIF: modelo do aparelho, coordenadas GPS etc.) e com rostos desfocados automaticamente;',
            'a legenda, se escrever uma, e a data em que a foto foi tirada;',
            'a distância até o atrativo, se você confirmar que está no local. A sua coordenada é usada só para esse cálculo e descartada; ela não é guardada nem publicada;',
            'um código aleatório do navegador, guardado só em forma embaralhada (hash), para limitar envios repetidos. Ele não identifica você.',
          ],
          'A foto passa por análise automática de conteúdo e de rostos (Google Cloud Vision) e por uma verificação anti-robô (Cloudflare Turnstile), serviços contratados pelo projeto. Depois, uma pessoa da coordenação ou da gestão do atrativo revisa. Só a foto aprovada aparece na página do atrativo, com a origem ("Visitante") e a data, sob licença CC BY 4.0, e pode ser usada na pesquisa sobre o fluxo turístico. Fotos recusadas não são publicadas.',
        ],
      },
      {
        title: 'Conta da estadia',
        body: [
          'Se o atrativo ou a pousada usa a conta unificada, a página `/conta/…` mostra os lançamentos da sua estadia identificados só pelo rótulo da unidade (quarto/mesa) — sem seu nome, telefone ou documento, e sem cadastro. O link é pessoal e temporário: ele expira no encerramento da conta ou no prazo informado pelo operador, e o servidor guarda apenas um verificador dele, não o link em si. Os registros de consumo e acerto são mantidos pelo tempo necessário à execução do serviço, à contabilidade do operador e às obrigações legais (LGPD, art. 7º, II e V); pedidos de refeição podem trazer observação curta sua (ex.: restrição alimentar), visível só à operação do local. Para acesso, correção ou dúvidas sobre esses dados, use o contato em "Seus direitos" — parte dos registros pode precisar ser mantida por obrigação legal ou fiscal do operador mesmo após o pedido.',
        ],
      },
      {
        title: 'Dados técnicos de acesso',
        body: [
          'Como em qualquer site, o servidor recebe a cada acesso o endereço IP e dados técnicos do aparelho e do navegador, para entregar a página, proteger o serviço contra abuso e corrigir falhas. Esses dados não são usados para identificar quem visita e não são compartilhados para publicidade.',
        ],
      },
      {
        title: 'Segurança',
        body: [
          'Toda comunicação entre o app e o servidor é criptografada (HTTPS).',
        ],
      },
      {
        title: 'Seus direitos',
        body: [
          'Não há conta a excluir. Para retirar uma foto que você enviou, informe a data e o atrativo pelo contato abaixo. Você pode apagar o cookie de idioma e a página de aviso limpando os dados deste site no navegador. Para dúvidas ou pedidos com base na Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018), escreva para [{email}](mailto:{email}).',
        ],
      },
      {
        title: 'Mudanças nesta política',
        body: [
          'Se o app passar a tratar outros dados, esta página será atualizada antes, com nova data de revisão.',
        ],
      },
    ],
  },
  terms: {
    title: 'Termos de uso',
    description:
      'Condições de uso do app e das páginas Atrativos do Jalapão e da conta da estadia: quem vende é o atrativo; a plataforma registra e facilita o acerto.',
    sections: [
      {
        title: '1. O serviço',
        body: [
          'O app Android **Atrativos do Jalapão** e as páginas públicas deste site que começam com `/atrativos` mostram informações sobre os atrativos do Território do Jalapão (Tocantins): situação de movimento, melhores horários, como chegar e orientações de visita. O serviço é mantido pela {legalName} (TrioVia), CNPJ {cnpj}, responsável pela plataforma, com a {partner} como parceira de pesquisa do projeto Jalapão Monitor, para informações sobre o fluxo turístico e o Plano de Manejo do território. Estes termos também valem para a página da conta da sua estadia (`/conta/…`), quando o atrativo ou a pousada onde você está hospedado usa a conta unificada (item 3). Ao usar o app ou essa página, você concorda com estes termos.',
        ],
      },
      {
        title: '2. Uso gratuito, sem cadastro — e quem vende',
        body: [
          'O app é gratuito e não exige conta nem login. Enviar fotos é opcional. O projeto Jalapão Monitor **não vende** ingressos, reservas, hospedagem, refeições ou qualquer produto: quem vende e presta esses serviços é cada atrativo, pousada ou restaurante (o **operador**), nas condições e preços que ele define e que devem ser confirmados no local. A plataforma apenas registra os lançamentos da sua conta da estadia e facilita o acerto com o operador (item 3) — ela não é parte da compra nem recebe o valor por você, salvo quando um meio de pagamento eletrônico contratado pelo operador processa o pagamento em nome dele.',
        ],
      },
      {
        title: '3. Conta da estadia (folio)',
        body: [
          'Quando o operador usa a conta unificada, os consumos da sua estadia (diárias, refeições e extras) são lançados numa conta só e acertados no checkout. Você pode acompanhar pelo link pessoal `/conta/…` entregue no check-in (QR ou código do operador), sem cadastro: ele mostra os itens lançados, o saldo e os pedidos de refeição da sua conta. Guarde esse link como uma senha — quem o tiver vê a sua conta; ele deixa de funcionar quando a conta é encerrada ou após o prazo informado pelo operador. Sem internet ou sem o link, o acerto continua sendo feito direto com o operador, no local: a página é um canal a mais, nunca o único.',
          [
            '**Preço antes do consumo.** O preço de cada item é o definido pelo operador e deve ser informado antes de você consumir ou encomendar (cardápio, tabela ou aviso no local). Na página da conta, o valor de um pedido de refeição aparece antes da confirmação quando o operador o cadastrou; refeição já incluída no pacote aparece como incluída. Se um preço não estiver claro, confirme com o operador antes — nenhum lançamento pode ser cobrado sem que você tenha tido como saber o valor.',
            '**Extrato itemizado e contestação.** Você tem direito de ver cada item da conta (o que é, quantidade, valor e data) na página e de pedir o extrato ao operador. Encontrou item que não reconhece ou valor divergente? Fale com o operador antes do acerto: lançamento errado é corrigido ou estornado na própria conta, com registro da correção — nada é apagado sem rastro. Pagar não significa abrir mão de reclamar depois pelos canais do operador e pelos órgãos de defesa do consumidor.',
            '**Encomenda de refeição pela página.** Ao confirmar um pedido (serviço, dia e número de pessoas) até o horário-limite informado na página, você assume o compromisso de consumo nas condições mostradas. Você pode cancelar sem custo pela própria página até esse horário-limite; depois dele, o cancelamento e eventual cobrança seguem a política informada pelo operador, sem prejuízo dos seus direitos de consumidor. Pedido já servido vira item da conta e se acerta no checkout.',
            '**Acerto e pagamento.** O saldo é pago ao operador, nos meios que ele aceita (dinheiro, Pix, cartão ou outro meio contratado por ele), inclusive de forma dividida entre meios. A página da conta, nesta versão, não recebe pagamento nem pede dados de cartão: se algum dia houver pagamento eletrônico, ele será processado pelo provedor contratado pelo operador, com identificação dele como recebedor, e estes termos serão atualizados antes. Guarde o comprovante que o operador entregar.',
            '**Responsabilidades.** Qualidade, entrega e preço do que foi consumido são responsabilidade do operador que vendeu/prestou. A plataforma responde pelo registro fiel dos lançamentos e pelo funcionamento da página, na extensão da lei. Nada nestes termos afasta a responsabilidade de quem a lei brasileira responsabiliza, nem limita direitos do Código de Defesa do Consumidor.',
          ],
        ],
      },
      {
        title: '4. Natureza das informações',
        body: [
          [
            'A situação de movimento vem de contagens feitas por monitores de campo e pode estar atrasada, incompleta ou indisponível, sobretudo onde não há internet.',
            'As informações servem para planejar a visita. Não substituem as orientações dos guias, condutores, monitores, proprietários e órgãos ambientais, nem a sinalização do local.',
            'Condições de estradas, rios, clima e acesso mudam sem aviso. Avalie sempre a segurança antes de se deslocar ou entrar na água.',
          ],
        ],
      },
      {
        title: '5. Uso responsável',
        body: [
          'Ao usar o app, você se compromete a:',
          [
            'respeitar as regras de cada atrativo, as unidades de conservação e as comunidades locais;',
            'não tentar interferir no funcionamento do serviço, sobrecarregá-lo ou acessar áreas restritas;',
            'não copiar o conteúdo em massa para fins comerciais sem autorização da coordenação do projeto.',
          ],
        ],
      },
      {
        title: '6. Fotos enviadas por você',
        body: [
          'Ao enviar uma foto pelo app, você declara e concorda que:',
          [
            'a foto é sua e foi tirada no dia, no atrativo indicado;',
            'não mostra pessoas em primeiro plano, crianças identificáveis, nudez, violência, propaganda, prints de tela ou qualquer conteúdo ilegal ou ofensivo;',
            'licencia a foto sob a [Creative Commons Atribuição 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/deed.pt-br): ela pode ser publicada no app e reutilizada, inclusive pela pesquisa, com crédito ao projeto Jalapão Monitor;',
            'a foto passa por filtros automáticos e por revisão humana; o projeto pode recusar, ocultar ou retirar qualquer foto a qualquer momento, sem aviso, e não é obrigado a publicar nenhuma;',
            'há limite de envios por dia, e envios abusivos podem ser bloqueados.',
          ],
          'Qualquer pessoa pode denunciar uma foto publicada; ela fica oculta até nova revisão. Para retirar uma foto sua, use o contato do item 11.',
        ],
      },
      {
        title: '7. Disponibilidade e responsabilidade',
        body: [
          'O serviço é oferecido como está, sem garantia de funcionamento contínuo. Podemos alterar, suspender ou encerrar recursos a qualquer momento. Na extensão permitida pela lei, o projeto não responde por decisões tomadas só com base nas informações do app, nem por danos decorrentes de falhas, atrasos ou indisponibilidade. Nada nestes termos limita direitos garantidos pelo Código de Defesa do Consumidor.',
        ],
      },
      {
        title: '8. Serviços de terceiros',
        body: [
          'Mapas (OpenStreetMap e CARTO) e o botão "Abrir no Google Maps" usam serviços de terceiros, com termos e políticas próprios. O envio de fotos usa a verificação anti-robô Cloudflare Turnstile e a análise automática Google Cloud Vision, contratadas pelo projeto.',
        ],
      },
      {
        title: '9. Privacidade',
        body: [
          'O tratamento de dados está descrito na [Política de privacidade](/atrativos/privacidade), que faz parte destes termos. A conta da estadia é identificada só pelo rótulo da unidade (quarto/mesa), sem seu nome ou telefone na página; os registros da conta são guardados pelo tempo necessário ao acerto, à contabilidade do operador e às obrigações legais, e você pode pedir acesso ou correção dos seus dados pelo contato do item 11.',
        ],
      },
      {
        title: '10. Mudanças e lei aplicável',
        body: [
          'Estes termos podem ser atualizados; a nova versão vale a partir da data de revisão indicada no topo. Aplica-se a lei brasileira.',
        ],
      },
      {
        title: '11. Contato',
        body: [
          'Dúvidas sobre estes termos: [{email}](mailto:{email}).',
        ],
      },
    ],
  },
  },
  en: {
  revised: 'Last revised: {date}.',
  translationNote: 'This is a translation of the original text, published in Portuguese.',
  privacy: {
    title: 'Privacy policy',
    description:
      'How the Atrativos do Jalapão app and pages handle data: no registration, no login, no usage analytics and no advertising.',
    sections: [
      {
        title: 'Who this policy applies to',
        body: [
          'This policy applies to the **Atrativos do Jalapão** Android app and to the public attraction pages of this website (addresses that start with `/atrativos`). The app opens those same pages, without an address bar. The platform operator is {legalName} (TrioVia), CNPJ {cnpj}. {partner} is a research partner of the Jalapão Monitor project. In the relationship with visitors, the attraction is the controller of visit data and TrioVia processes that data on its behalf; TrioVia is the controller of the platform’s data. Data protection officer: Rafael, at the contact email below.',
        ],
      },
      {
        title: 'What we do not collect',
        body: [
          [
            'There is no registration, account or login.',
            'We do not ask for your name, email, phone number, ID or contacts.',
            'Your location does not leave your device, with one exception that you choose: when sending a photo, if you tap "Confirm I\'m here" (see below).',
            'We do not use usage analytics, tracking or advertising tools.',
            'We do not sell or share data with third parties for advertising.',
          ],
        ],
      },
      {
        title: 'What the app and the pages do',
        body: [
          [
            'They show the status of each attraction. Every minute, the page asks the server for the updated status. The request carries no data about you, and the reply contains only totals per attraction.',
            'Attraction photos come from the project’s own server. Fonts are served by this website.',
            'If you choose another language, the website stores that choice in a cookie on your device (`atrativos-lang`), only to remember the language.',
            'To work without internet, the app stores on your device the offline notice page and the attraction pages you have already visited, updating them when the connection returns. The status shown offline may be out of date. These copies contain no personal data about you and can be deleted by clearing the app’s or browser’s data.',
            '**Location, only if you ask.** The "Near me" button asks your device for your location to sort attractions, guesthouses and restaurants by distance. The calculation is made on the device itself: the location is neither sent to our server nor stored. If you do not tap the button, nothing is requested; you can deny or withdraw the permission at any time in your device settings.',
            'Maps are drawn with images from the OpenStreetMap and CARTO servers. To deliver those images, they receive your device’s IP address and the map area on the screen (not your location). Each has its own privacy policy.',
            'The button that opens the map app or Google Maps takes you to that service, which has its own privacy policy. Google only receives something if you tap it.',
          ],
        ],
      },
      {
        title: 'If you send a photo',
        body: [
          'Sending a photo is optional and does not require registration. When you send one, the project receives and stores:',
          [
            'the photo, rebuilt by the server without the file’s hidden data (EXIF: device model, GPS coordinates etc.) and with faces blurred automatically;',
            'the caption, if you write one, and the date the photo was taken;',
            'the distance to the attraction, if you confirm that you are on site. Your coordinates are used only for that calculation and then discarded; they are neither stored nor published;',
            'a random browser code, stored only in scrambled form (hash), to limit repeated uploads. It does not identify you.',
          ],
          'The photo goes through automatic content and face analysis (Google Cloud Vision) and an anti-robot check (Cloudflare Turnstile), services contracted by the project. Then a person from the coordination team or from the attraction’s management reviews it. Only approved photos appear on the attraction’s page, with their origin ("Visitor") and date, under the CC BY 4.0 licence, and may be used in research on tourist flow. Rejected photos are not published.',
        ],
      },
      {
        title: 'Stay account',
        body: [
          'If the attraction or guesthouse uses the unified account, the `/conta/…` page shows the charges for your stay identified only by the unit label (room/table) — without your name, phone number or ID, and without registration. The link is personal and temporary: it expires when the account is closed or after the period stated by the operator, and the server stores only a verifier of it, not the link itself. Records of consumption and settlement are kept for as long as needed to provide the service, for the operator’s accounting and for legal obligations (LGPD, art. 7, II and V); meal orders may include a short note from you (e.g., a dietary restriction), visible only to the venue’s staff. To access, correct or ask about this data, use the contact in "Your rights" — some records may have to be kept because of the operator’s legal or tax obligations even after your request.',
        ],
      },
      {
        title: 'Technical access data',
        body: [
          'As with any website, on each visit the server receives the IP address and technical data about the device and browser, in order to deliver the page, protect the service against abuse and fix faults. This data is not used to identify visitors and is not shared for advertising.',
        ],
      },
      {
        title: 'Security',
        body: [
          'All communication between the app and the server is encrypted (HTTPS).',
        ],
      },
      {
        title: 'Your rights',
        body: [
          'There is no account to delete. To withdraw a photo you sent, give the date and the attraction using the contact below. You can delete the language cookie and the offline notice page by clearing this website’s data in your browser. For questions or requests under Brazil’s General Data Protection Law (LGPD, Law 13,709/2018), write to [{email}](mailto:{email}).',
        ],
      },
      {
        title: 'Changes to this policy',
        body: [
          'If the app starts to process other data, this page will be updated first, with a new revision date.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of use',
    description:
      'Conditions for using the Atrativos do Jalapão app and pages and the stay account: the attraction is the seller; the platform records charges and makes settling easier.',
    sections: [
      {
        title: '1. The service',
        body: [
          'The **Atrativos do Jalapão** Android app and the public pages of this website that start with `/atrativos` show information about the attractions of the Jalapão Territory (Tocantins, Brazil): crowd status, best times, how to get there and visiting guidance. The service is maintained by {legalName} (TrioVia), CNPJ {cnpj}, the platform operator, with {partner} as research partner of the Jalapão Monitor project, for information on tourist flow and the territory’s Management Plan. These terms also apply to the page with the account for your stay (`/conta/…`), when the attraction or guesthouse where you are staying uses the unified account (item 3). By using the app or that page, you agree to these terms.',
        ],
      },
      {
        title: '2. Free use, without registration — and who sells',
        body: [
          'The app is free and does not require an account or login. Sending photos is optional. The Jalapão Monitor project **does not sell** tickets, bookings, accommodation, meals or any product: these services are sold and provided by each attraction, guesthouse or restaurant (the **operator**), under the conditions and prices it sets, which should be confirmed on site. The platform only records the charges on your stay account and makes it easier to settle with the operator (item 3) — it is not a party to the purchase and does not receive the amount for you, except when an electronic payment method contracted by the operator processes the payment on its behalf.',
        ],
      },
      {
        title: '3. Stay account (folio)',
        body: [
          'When the operator uses the unified account, what you consume during your stay (room rates, meals and extras) is posted to a single account and settled at check-out. You can follow it through the personal link `/conta/…` given to you at check-in (QR code or code from the operator), without registration: it shows the posted items, the balance and your account’s meal orders. Keep this link as you would a password — whoever has it can see your account; it stops working when the account is closed or after the period stated by the operator. Without internet or without the link, you still settle directly with the operator, on site: the page is an additional channel, never the only one.',
          [
            '**Price before consumption.** The price of each item is set by the operator and must be given to you before you consume or order (menu, price list or notice on site). On the account page, the price of a meal order appears before confirmation when the operator has registered it; a meal already included in the package is shown as included. If a price is not clear, check with the operator first — no charge may be made unless you had a way of knowing the amount.',
            '**Itemised statement and disputes.** You are entitled to see each item on the account (what it is, quantity, amount and date) on the page and to ask the operator for the statement. Did you find an item you do not recognise or an amount that differs? Talk to the operator before settling: a wrong charge is corrected or reversed on the account itself, with a record of the correction — nothing is deleted without a trace. Paying does not mean giving up the right to complain later through the operator’s channels and the consumer protection agencies.',
            '**Ordering meals on the page.** By confirming an order (meal, day and number of people) before the deadline shown on the page, you commit to consume it under the conditions shown. You can cancel free of charge on the page itself until that deadline; after it, cancellation and any charge follow the policy stated by the operator, without prejudice to your consumer rights. An order already served becomes an item on the account and is settled at check-out.',
            '**Settlement and payment.** The balance is paid to the operator, by the methods it accepts (cash, Pix, card or another method it has contracted), including split between methods. In this version, the account page does not take payments or ask for card details: if electronic payment is ever offered, it will be processed by the provider contracted by the operator, identifying the operator as the recipient, and these terms will be updated first. Keep the receipt the operator gives you.',
            '**Responsibilities.** The quality, delivery and price of what was consumed are the responsibility of the operator that sold or provided it. The platform is responsible for faithfully recording the charges and for the operation of the page, to the extent of the law. Nothing in these terms removes the liability of those whom Brazilian law holds liable, or limits rights under the Brazilian Consumer Protection Code.',
          ],
        ],
      },
      {
        title: '4. Nature of the information',
        body: [
          [
            'Crowd status comes from counts made by field monitors and may be delayed, incomplete or unavailable, especially where there is no internet.',
            'The information is meant for planning your visit. It does not replace the advice of guides, drivers, monitors, owners and environmental agencies, or the signs on site.',
            'Road, river, weather and access conditions change without notice. Always assess safety before travelling or entering the water.',
          ],
        ],
      },
      {
        title: '5. Responsible use',
        body: [
          'By using the app, you undertake to:',
          [
            'respect the rules of each attraction, protected areas and local communities;',
            'not try to interfere with the operation of the service, overload it or access restricted areas;',
            'not copy the content in bulk for commercial purposes without authorisation from the project’s coordination team.',
          ],
        ],
      },
      {
        title: '6. Photos you send',
        body: [
          'By sending a photo through the app, you declare and agree that:',
          [
            'the photo is yours and was taken on the day, at the attraction indicated;',
            'it does not show people in the foreground, identifiable children, nudity, violence, advertising, screenshots or any illegal or offensive content;',
            'you license the photo under [Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/deed.en): it may be published in the app and reused, including for research, with credit to the Jalapão Monitor project;',
            'the photo goes through automatic filters and human review; the project may refuse, hide or remove any photo at any time, without notice, and is not obliged to publish any;',
            'there is a limit on uploads per day, and abusive uploads may be blocked.',
          ],
          'Anyone can report a published photo; it is hidden until it is reviewed again. To withdraw a photo of yours, use the contact in item 11.',
        ],
      },
      {
        title: '7. Availability and liability',
        body: [
          'The service is offered as is, with no guarantee of continuous operation. We may change, suspend or end features at any time. To the extent permitted by law, the project is not liable for decisions made solely on the basis of the information in the app, or for damage arising from faults, delays or unavailability. Nothing in these terms limits rights guaranteed by the Brazilian Consumer Protection Code.',
        ],
      },
      {
        title: '8. Third-party services',
        body: [
          'Maps (OpenStreetMap and CARTO) and the button that opens Google Maps use third-party services, with their own terms and policies. Photo uploads use the Cloudflare Turnstile anti-robot check and Google Cloud Vision automatic analysis, contracted by the project.',
        ],
      },
      {
        title: '9. Privacy',
        body: [
          'Data processing is described in the [Privacy policy](/atrativos/privacidade), which is part of these terms. The stay account is identified only by the unit label (room/table), without your name or phone number on the page; account records are kept for as long as needed for settlement, for the operator’s accounting and for legal obligations, and you can request access to or correction of your data through the contact in item 11.',
        ],
      },
      {
        title: '10. Changes and applicable law',
        body: [
          'These terms may be updated; the new version applies from the revision date shown at the top. Brazilian law applies.',
        ],
      },
      {
        title: '11. Contact',
        body: [
          'Questions about these terms: [{email}](mailto:{email}).',
        ],
      },
    ],
  },
  },
  es: {
  revised: 'Última revisión: {date}.',
  translationNote: 'Esta es una traducción del texto original, publicado en portugués.',
  privacy: {
    title: 'Política de privacidad',
    description:
      'Cómo tratan los datos la app y las páginas Atrativos do Jalapão: sin registro, sin inicio de sesión, sin análisis de uso y sin publicidad.',
    sections: [
      {
        title: 'A quién se aplica esta política',
        body: [
          'A la app Android **Atrativos do Jalapão** y a las páginas públicas de atractivos de este sitio (direcciones que empiezan con `/atrativos`). La app abre esas mismas páginas, sin barra de direcciones. La responsable de la plataforma es {legalName} (TrioVia), CNPJ {cnpj}. {partner} es socia de investigación del proyecto Jalapão Monitor. En la relación con el turista, el atractivo es el responsable del tratamiento de los datos de la visita y TrioVia trata esos datos en su nombre; TrioVia es responsable del tratamiento de los datos de la plataforma. Encargado de protección de datos: Rafael, en el correo de contacto indicado abajo.',
        ],
      },
      {
        title: 'Qué no recopilamos',
        body: [
          [
            'No hay registro, cuenta ni inicio de sesión.',
            'No pedimos nombre, correo, teléfono, documento ni contactos.',
            'Tu ubicación no sale del dispositivo, con una excepción que tú eliges: al enviar una foto, si tocas "Confirmar que estoy aquí" (ver abajo).',
            'No usamos herramientas de análisis de uso, rastreo ni publicidad.',
            'No vendemos ni compartimos datos con terceros para publicidad.',
          ],
        ],
      },
      {
        title: 'Qué hacen la app y las páginas',
        body: [
          [
            'Muestran la situación de cada atractivo. Cada minuto, la página pide al servidor la situación actualizada. La solicitud no lleva ningún dato tuyo, y la respuesta trae solo totales por atractivo.',
            'Las fotos de los atractivos vienen del servidor del propio proyecto. Las fuentes tipográficas las sirve este sitio.',
            'Si eliges otro idioma, el sitio guarda esa elección en una cookie en tu dispositivo (`atrativos-lang`), solo para recordar el idioma.',
            'Para funcionar sin internet, la app guarda en tu dispositivo la página de aviso y las páginas de atractivos que ya visitaste, y las actualiza cuando vuelve la conexión. La situación mostrada sin conexión puede estar desactualizada. Esas copias no contienen datos personales tuyos y pueden eliminarse borrando los datos de la app o del navegador.',
            '**Ubicación, solo si la pides.** El botón "Cerca de mí" pide al dispositivo tu ubicación para ordenar los atractivos, posadas y restaurantes por distancia. El cálculo se hace en el propio dispositivo: la ubicación no se envía a nuestro servidor ni se guarda. Si no tocas el botón, no se pide nada; puedes negar o retirar el permiso en cualquier momento en los ajustes del dispositivo.',
            'Los mapas se dibujan con imágenes de los servidores de OpenStreetMap y de CARTO. Para entregar esas imágenes, reciben la dirección IP del dispositivo y la zona del mapa que está en pantalla (no tu ubicación). Cada uno tiene su propia política de privacidad.',
            'El botón que abre la app de mapas o Google Maps lleva a ese servicio, que tiene su propia política de privacidad. Google solo recibe algo si lo tocas.',
          ],
        ],
      },
      {
        title: 'Si envías una foto',
        body: [
          'Enviar una foto es opcional y no exige registro. Cuando la envías, el proyecto recibe y guarda:',
          [
            'la foto, rehecha por el servidor sin los datos ocultos del archivo (EXIF: modelo del dispositivo, coordenadas GPS, etc.) y con las caras difuminadas automáticamente;',
            'la leyenda, si escribes una, y la fecha en que se tomó la foto;',
            'la distancia hasta el atractivo, si confirmas que estás en el lugar. Tu coordenada se usa solo para ese cálculo y se descarta; no se guarda ni se publica;',
            'un código aleatorio del navegador, guardado solo de forma cifrada (hash), para limitar envíos repetidos. No te identifica.',
          ],
          'La foto pasa por un análisis automático de contenido y de caras (Google Cloud Vision) y por una verificación antirrobot (Cloudflare Turnstile), servicios contratados por el proyecto. Después, una persona de la coordinación o de la gestión del atractivo la revisa. Solo la foto aprobada aparece en la página del atractivo, con el origen ("Visitante") y la fecha, bajo licencia CC BY 4.0, y puede usarse en la investigación sobre el flujo turístico. Las fotos rechazadas no se publican.',
        ],
      },
      {
        title: 'Cuenta de la estadía',
        body: [
          'Si el atractivo o la posada usa la cuenta unificada, la página `/conta/…` muestra los cargos de tu estadía identificados solo por el nombre de la unidad (habitación/mesa), sin tu nombre, teléfono ni documento, y sin registro. El enlace es personal y temporal: vence al cerrarse la cuenta o en el plazo informado por el operador, y el servidor guarda solo un verificador, no el enlace en sí. Los registros de consumo y pago se mantienen por el tiempo necesario para prestar el servicio, para la contabilidad del operador y para las obligaciones legales (LGPD, art. 7, II y V); los pedidos de comida pueden llevar una observación breve tuya (p. ej., una restricción alimentaria), visible solo para el personal del lugar. Para acceder a esos datos, corregirlos o hacer consultas, usa el contacto de "Tus derechos": parte de los registros puede tener que mantenerse por obligación legal o fiscal del operador incluso después de la solicitud.',
        ],
      },
      {
        title: 'Datos técnicos de acceso',
        body: [
          'Como en cualquier sitio, el servidor recibe en cada acceso la dirección IP y datos técnicos del dispositivo y del navegador, para entregar la página, proteger el servicio contra abusos y corregir fallas. Esos datos no se usan para identificar a quien visita ni se comparten para publicidad.',
        ],
      },
      {
        title: 'Seguridad',
        body: [
          'Toda la comunicación entre la app y el servidor está cifrada (HTTPS).',
        ],
      },
      {
        title: 'Tus derechos',
        body: [
          'No hay cuenta que eliminar. Para retirar una foto que enviaste, indica la fecha y el atractivo por el contacto de abajo. Puedes borrar la cookie de idioma y la página de aviso eliminando los datos de este sitio en el navegador. Para consultas o solicitudes basadas en la Ley General de Protección de Datos de Brasil (LGPD, Ley 13.709/2018), escribe a [{email}](mailto:{email}).',
        ],
      },
      {
        title: 'Cambios en esta política',
        body: [
          'Si la app pasa a tratar otros datos, esta página se actualizará antes, con una nueva fecha de revisión.',
        ],
      },
    ],
  },
  terms: {
    title: 'Términos de uso',
    description:
      'Condiciones de uso de la app y las páginas Atrativos do Jalapão y de la cuenta de la estadía: quien vende es el atractivo; la plataforma registra y facilita el pago.',
    sections: [
      {
        title: '1. El servicio',
        body: [
          'La app Android **Atrativos do Jalapão** y las páginas públicas de este sitio que empiezan con `/atrativos` muestran información sobre los atractivos del Territorio del Jalapão (Tocantins, Brasil): situación de movimiento, mejores horarios, cómo llegar y orientaciones de visita. El servicio lo mantiene {legalName} (TrioVia), CNPJ {cnpj}, responsable de la plataforma, con {partner} como socia de investigación del proyecto Jalapão Monitor, para información sobre el flujo turístico y el Plan de Manejo del territorio. Estos términos también valen para la página de la cuenta de tu estadía (`/conta/…`), cuando el atractivo o la posada donde te alojas usa la cuenta unificada (punto 3). Al usar la app o esa página, aceptas estos términos.',
        ],
      },
      {
        title: '2. Uso gratuito, sin registro — y quién vende',
        body: [
          'La app es gratuita y no exige cuenta ni inicio de sesión. Enviar fotos es opcional. El proyecto Jalapão Monitor **no vende** entradas, reservas, alojamiento, comidas ni ningún producto: quien vende y presta esos servicios es cada atractivo, posada o restaurante (el **operador**), en las condiciones y precios que define y que deben confirmarse en el lugar. La plataforma solo registra los cargos de tu cuenta de la estadía y facilita el pago al operador (punto 3): no es parte de la compra ni recibe el valor por ti, salvo cuando un medio de pago electrónico contratado por el operador procesa el pago en su nombre.',
        ],
      },
      {
        title: '3. Cuenta de la estadía (folio)',
        body: [
          'Cuando el operador usa la cuenta unificada, los consumos de tu estadía (tarifas diarias, comidas y extras) se registran en una sola cuenta y se pagan en el check-out. Puedes seguirla con el enlace personal `/conta/…` entregado en el check-in (QR o código del operador), sin registro: muestra los cargos, el saldo y los pedidos de comida de tu cuenta. Guarda ese enlace como una contraseña: quien lo tenga ve tu cuenta; deja de funcionar cuando la cuenta se cierra o después del plazo informado por el operador. Sin internet o sin el enlace, el pago se sigue haciendo directamente con el operador, en el lugar: la página es un canal más, nunca el único.',
          [
            '**Precio antes del consumo.** El precio de cada ítem lo define el operador y debe informarse antes de que consumas o encargues (menú, tabla o aviso en el lugar). En la página de la cuenta, el valor de un pedido de comida aparece antes de la confirmación cuando el operador lo registró; una comida ya incluida en el paquete aparece como incluida. Si un precio no está claro, confírmalo antes con el operador: ningún cargo puede cobrarse sin que hayas tenido cómo saber el valor.',
            '**Detalle de la cuenta y reclamos.** Tienes derecho a ver cada ítem de la cuenta (qué es, cantidad, valor y fecha) en la página y a pedir el detalle al operador. ¿Encontraste un ítem que no reconoces o un valor diferente? Habla con el operador antes de pagar: un cargo equivocado se corrige o se revierte en la propia cuenta, con registro de la corrección; nada se borra sin dejar rastro. Pagar no significa renunciar a reclamar después por los canales del operador y los organismos de defensa del consumidor.',
            '**Encargo de comida por la página.** Al confirmar un pedido (servicio, día y número de personas) antes del horario límite informado en la página, asumes el compromiso de consumo en las condiciones mostradas. Puedes cancelar sin costo en la propia página hasta ese horario; después, la cancelación y un eventual cobro siguen la política informada por el operador, sin perjuicio de tus derechos como consumidor. Un pedido ya servido pasa a ser un ítem de la cuenta y se paga en el check-out.',
            '**Pago.** El saldo se paga al operador, por los medios que acepta (efectivo, Pix, tarjeta u otro medio contratado por él), incluso dividido entre medios. En esta versión, la página de la cuenta no recibe pagos ni pide datos de tarjeta: si algún día hubiera pago electrónico, lo procesará el proveedor contratado por el operador, identificándolo como receptor, y estos términos se actualizarán antes. Guarda el comprobante que te entregue el operador.',
            '**Responsabilidades.** La calidad, la entrega y el precio de lo consumido son responsabilidad del operador que lo vendió o prestó. La plataforma responde por el registro fiel de los cargos y por el funcionamiento de la página, en la medida de la ley. Nada en estos términos elimina la responsabilidad de quien la ley brasileña considera responsable, ni limita derechos del Código de Defensa del Consumidor de Brasil.',
          ],
        ],
      },
      {
        title: '4. Naturaleza de la información',
        body: [
          [
            'La situación de movimiento viene de conteos hechos por monitores de campo y puede estar atrasada, incompleta o no disponible, sobre todo donde no hay internet.',
            'La información sirve para planificar la visita. No sustituye las orientaciones de guías, conductores, monitores, propietarios y organismos ambientales, ni la señalización del lugar.',
            'Las condiciones de caminos, ríos, clima y acceso cambian sin aviso. Evalúa siempre la seguridad antes de desplazarte o entrar en el agua.',
          ],
        ],
      },
      {
        title: '5. Uso responsable',
        body: [
          'Al usar la app, te comprometes a:',
          [
            'respetar las normas de cada atractivo, las áreas protegidas y las comunidades locales;',
            'no intentar interferir en el funcionamiento del servicio, sobrecargarlo ni acceder a áreas restringidas;',
            'no copiar el contenido en masa con fines comerciales sin autorización de la coordinación del proyecto.',
          ],
        ],
      },
      {
        title: '6. Fotos que envías',
        body: [
          'Al enviar una foto por la app, declaras y aceptas que:',
          [
            'la foto es tuya y fue tomada en el día, en el atractivo indicado;',
            'no muestra personas en primer plano, niños identificables, desnudez, violencia, publicidad, capturas de pantalla ni ningún contenido ilegal u ofensivo;',
            'licencias la foto bajo [Creative Commons Atribución 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/deed.es): puede publicarse en la app y reutilizarse, incluso para la investigación, con crédito al proyecto Jalapão Monitor;',
            'la foto pasa por filtros automáticos y revisión humana; el proyecto puede rechazar, ocultar o retirar cualquier foto en cualquier momento, sin aviso, y no está obligado a publicar ninguna;',
            'hay un límite de envíos por día, y los envíos abusivos pueden bloquearse.',
          ],
          'Cualquier persona puede denunciar una foto publicada; queda oculta hasta una nueva revisión. Para retirar una foto tuya, usa el contacto del punto 11.',
        ],
      },
      {
        title: '7. Disponibilidad y responsabilidad',
        body: [
          'El servicio se ofrece tal como está, sin garantía de funcionamiento continuo. Podemos modificar, suspender o terminar funciones en cualquier momento. En la medida permitida por la ley, el proyecto no responde por decisiones tomadas solo con base en la información de la app, ni por daños derivados de fallas, atrasos o falta de disponibilidad. Nada en estos términos limita derechos garantizados por el Código de Defensa del Consumidor de Brasil.',
        ],
      },
      {
        title: '8. Servicios de terceros',
        body: [
          'Los mapas (OpenStreetMap y CARTO) y el botón que abre Google Maps usan servicios de terceros, con términos y políticas propios. El envío de fotos usa la verificación antirrobot Cloudflare Turnstile y el análisis automático Google Cloud Vision, contratados por el proyecto.',
        ],
      },
      {
        title: '9. Privacidad',
        body: [
          'El tratamiento de datos se describe en la [Política de privacidad](/atrativos/privacidade), que forma parte de estos términos. La cuenta de la estadía se identifica solo por el nombre de la unidad (habitación/mesa), sin tu nombre ni teléfono en la página; los registros de la cuenta se guardan por el tiempo necesario para el pago, la contabilidad del operador y las obligaciones legales, y puedes pedir acceso o corrección de tus datos por el contacto del punto 11.',
        ],
      },
      {
        title: '10. Cambios y ley aplicable',
        body: [
          'Estos términos pueden actualizarse; la nueva versión vale a partir de la fecha de revisión indicada arriba. Se aplica la ley brasileña.',
        ],
      },
      {
        title: '11. Contacto',
        body: [
          'Consultas sobre estos términos: [{email}](mailto:{email}).',
        ],
      },
    ],
  },
  },
};
