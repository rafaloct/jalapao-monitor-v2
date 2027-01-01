/**
 * i18n da experiência pública de atrativos (`/atrativos`, `/atrativos/[id]`).
 *
 * Módulo puro (sem React nem `window`), usado tanto no servidor quanto no
 * cliente. O idioma é resolvido no servidor (cookie `atrativos-lang`, depois
 * `Accept-Language`) para que o HTML já saia no idioma certo; o seletor grava
 * o cookie. Nomes próprios de atrativos e os textos editoriais de
 * `place-copy.json` permanecem como publicados.
 */

import type { PlaceType } from './types';

export const ATRATIVOS_LANGS = ['pt', 'en', 'es'] as const;
export type AtrativosLang = (typeof ATRATIVOS_LANGS)[number];
export const ATRATIVOS_LANG_COOKIE = 'atrativos-lang';

const pt = {
  common: {
    switcherLabel: 'Escolher idioma',
    languageNames: { pt: 'Português', en: 'Inglês', es: 'Espanhol' },
    skipLink: 'Pular para o conteúdo',
    brandName: 'Atrativos do Jalapão',
    homeLink: 'Início',
    queueLink: 'Já está na fila? Ver sua posição',
    footerProject:
      'Atrativos do Jalapão — plataforma mantida pela TrioVia para acompanhar o fluxo turístico e apoiar a visita responsável ao território.',
    footerDisclaimer:
      'A situação de cada local vem dos registros dos monitores de campo e é uma estimativa operacional. Horários em horário de Brasília. Fotos: créditos indicados em cada página.',
    photoAlt: 'Foto de {title}',
    typeAlt: '{type}: {title}',
    navigation: 'Navegação',
    allAttractions: 'Todos os atrativos',
    offersTitle: 'No Jalapão hoje',
    offersUntil: 'até {time}',
    offersSpots: '{count} vagas informativas',
    units: {
      banhistas: 'banhistas',
      leitos: 'leitos',
      lugares: 'lugares',
      passagens: 'passagens',
      pessoas: 'pessoas',
    },
  },
  situation: {
    label: 'Situação agora',
    srPrefix: 'Situação agora: ',
    livre: 'Livre',
    movimentado: 'Movimentado',
    lotado: 'Lotado',
    sem_registro: 'Sem registro recente',
    fechado: 'Fechado agora',
    updatedAt: 'Atualizado às {time} (horário de Brasília). Atualiza sozinho a cada minuto.',
    updateFailed:
      'Não foi possível atualizar. Dados de {time} (horário de Brasília); tentando de novo a cada minuto.',
    lastActivityShort: 'último movimento às {time}',
    lastActivityFull: 'Último movimento registrado às {time} (horário de Brasília).',
    noActivityToday: 'Nenhum movimento registrado hoje.',
    estimateNote:
      'Dados registrados pelos monitores de campo. É uma estimativa operacional, não uma reserva.',
    inWater: 'Na água agora',
    onSite: 'No local agora',
    visitLimit: 'limite de visitação: {limit} {unit}',
    inQueue: 'Na fila',
    group: 'grupo',
    groups: 'grupos',
    peopleWaitingOne: '{count} pessoa aguardando',
    peopleWaiting: '{count} pessoas aguardando',
    levelText: {
      livre: 'Há espaço agora.',
      movimentado: 'Local com movimento. Pode haver espera.',
      lotado: 'O local está no limite de visitação. Aguarde a sua vez ou volte mais tarde.',
      lotadoQuota: 'O limite de visitação do dia foi atingido.',
      sem_registro:
        'Nenhum movimento registrado na última hora e meia. O local pode estar sem monitoramento ou fechado neste momento.',
      fechado:
        'O local está fora do horário de funcionamento cadastrado e sem movimento registrado.',
    },
  },
  light: {
    title: 'O Jalapão pela luz do dia',
    lead:
      'A mesma terra muda de cor do nascer ao pôr do sol. Veja cada lugar na sua luz.',
    untilSunset: 'Faltam {time} para o pôr do sol no Jalapão.',
    nextSunrise: 'Próximo nascer do sol no Jalapão: por volta das {time}.',
    sunrise: 'Nascer do sol',
    highest: 'Sol mais alto',
    sunset: 'Pôr do sol',
    now: 'Luz de agora',
    note:
      'São momentos, não um roteiro de um dia: os lugares ficam em municípios diferentes. Horários do sol calculados para Mateiros (TO). Confirme acesso e funcionamento com o local ou seu condutor.',
    phase: {
      amanhecer: 'Ao nascer do sol',
      manha: 'De manhã',
      sol_alto: 'Com o sol alto',
      fim_de_tarde: 'No fim da tarde',
      por_do_sol: 'No pôr do sol',
    },
    line: {
      amanhecer:
        'Uma subida íngreme antes do amanhecer. Lá do alto, chapadões e veredas.',
      manha:
        'Fendas frescas entre paredões de 12 metros, raízes suspensas e filetes de água.',
      sol_alto: 'Conforme o sol, a água da nascente muda entre o azul e o verde.',
      fim_de_tarde: 'Areia fina e alaranjada, com a Serra do Espírito Santo ao fundo.',
      por_do_sol: 'Arcos de arenito esculpidos pelo vento emolduram o sol que se põe.',
    },
  },
  index: {
    heroTitle: 'Descubra o Jalapão com calma e cuidado',
    heroBody:
      'Fervedouros, cachoeiras, serras e dunas do território. Consulte acesso, horários e — quando houver registro dos monitores — a situação em tempo real para visitar com calma e proteger as nascentes.',
    offersNote: 'Avisos declarados pelos locais, válidos até o horário indicado.',
    mapTitle: 'Mapa dos atrativos',
    filterByType: 'Filtrar por tipo',
    all: 'Todos ({count})',
    municipio: 'Município',
    allMunicipios: 'Todos os municípios',
    filter: 'Filtrar',
    clearFilters: 'Limpar filtros',
    searchLabel: 'Buscar por nome',
    searchPlaceholder: 'Buscar atrativo (ex.: dunas, japonês)',
    searchClear: 'Limpar busca',
    noLiveTelemetryBanner:
      'Sem monitoramento ao vivo neste momento. Os atrativos abaixo podem estar abertos normalmente — abra cada página para horários, acesso e orientações.',
    tabAtrativos: 'Atrativos',
    tabHospitality: 'Hospedagem e gastronomia',
    hospitalityNote: 'Pousadas e restaurantes cadastrados. Esta lista não tem monitoramento ao vivo.',
    hospitalityEmpty: 'Nenhum estabelecimento publicado no momento.',
    hospitalitySearchPlaceholder: 'Buscar pousada ou restaurante',
    hospitalityAllTypes: 'Todos ({count})',
    hospitalityOpenDetails: 'Ver informações',
    hospitalityNoContact: 'Telefone e tarifas não cadastrados neste portal.',
    hospitalityOpenMap: 'Abrir no mapa',
    hospitalityMapApprox: 'Abre busca pelo nome do estabelecimento no mapa.',
    hospitalityClose: 'Fechar',
    hospitalityNoResults: 'Nenhuma pousada ou restaurante com esses filtros.',
    hospitalityHours: 'Horário cadastrado',
    hospitalityPhone: 'Telefone cadastrado',
    hospitalityCountOne: '1 estabelecimento',
    hospitalityCountMany: '{count} estabelecimentos',
    oneAttraction: '1 atrativo',
    manyAttractions: '{count} atrativos',
    loadError: 'Não foi possível carregar os atrativos agora. Tente novamente em instantes.',
    noResults: 'Nenhum atrativo encontrado com esses filtros.',
  },
  map: {
    modeLabel: 'Modo do mapa',
    explore: 'Explorar',
    nearMe: 'Perto de mim',
    region: 'Na região',
    nearYou: 'Perto de você (em linha reta)',
    orderNote:
      'Ordem por distância em linha reta, sem tempo de estrada. Listar não é recomendar.',
    withoutPosition: '{count} atrativos sem posição pública não entram nesta ordem.',
    straightKm: '{km} km em linha reta',
    hospitalityNearYou: 'Hospedagem e restaurantes perto de você',
    hospitalityNote: 'Estabelecimentos com localização própria cadastrada. Sem monitoramento ao vivo.',
    lodging: 'Hospedagem',
    restaurant: 'Restaurante',
    precision: 'Localização ligada — precisão de ~{meters} m',
    imprecise:
      'Localização imprecisa (cerca de {km} km): a ordem pode não ser exata.',
    processedLocally: 'Processada só neste navegador. Nada é salvo.',
    stop: 'Desligar localização',
    useLocation: 'Usar minha localização',
    privacyNote: 'Fica só no seu dispositivo (navegador): não enviamos nem guardamos a sua posição.',
    locating: 'Procurando sua localização…',
    denied:
      'Você não permitiu o acesso à localização. Tudo bem: o mapa e a lista seguem iguais.',
    unavailable:
      'Não foi possível obter sua localização agora (sinal ou GPS). O mapa e a lista seguem iguais.',
    countAll: '{total} atrativos públicos no mapa',
    countPartial: '{shown} de {total} atrativos no mapa ({without} sem coordenada pública)',
    seeList: 'Ver lista',
    sameSituation:
      'O mapa mostra a mesma situação da lista. A lista traz todos os atrativos, inclusive os sem posição no mapa.',
    viewAttraction: 'Ver atrativo',
    regionPick: 'Ver a região de um atrativo',
    regionHelp: 'Mostra os atrativos públicos do mesmo corredor de estrada.',
    regionChoose: 'Escolha um atrativo',
    regionSubmit: 'Ver região',
    anchorLabel: 'Este atrativo — ',
  },
  detail: {
    aboutFallback: 'Sobre o lugar',
    forWho: 'Para quem: ',
    photoCredit: 'Foto: {credit}',
    hoursTitle: 'Horário de funcionamento',
    hoursNote:
      'Horário de Brasília, conforme cadastro do local. Pode mudar em feriados e na época de chuvas.',
    bestTimeTitle: 'Melhor horário',
    bestTimeNote:
      'Indicação geral dos roteiros do território. Confirme o funcionamento com o local ou com seu condutor.',
    responsibleTitle: 'Como visitar com responsabilidade',
    inviteTitle: 'Planeje sua visita',
    gpsUnexact:
      'Busca pelo nome do lugar. Confirme o caminho com seu condutor: no Jalapão, muitos acessos são por estrada de areia.',
    nearbyTitle: 'Na região deste atrativo',
    nearbyNoneTitle: 'Nenhum outro atrativo público cadastrado neste corredor de estrada.',
    nearbyNoneBody:
      'Isso não quer dizer que não haja nada para ver — só que não temos registro de outros atrativos aqui.',
    seeMap: 'Ver o mapa do Jalapão',
    nearbyNote: 'Outros atrativos públicos do mesmo corredor de estrada. Listar não é recomendar.',
    roadKm: '{km} km pela estrada — aprox. {minutes} min',
    // Sem tempo de estrada confiável, o turista vê só a linha reta e este
    // aviso — nunca o jargão interno da matriz viária (#268).
    sandRoadWarn: 'Estrada de areia — confirme o caminho com o condutor.',
    contentInPortuguese: 'Conteúdo em português.',
    ratioWarn: 'O caminho pela estrada é bem maior que a linha reta.',
    surfaceAreia: 'Estrada de areia (4×4)',
    surfaceTerra: 'Estrada de terra',
    surfaceAsfalto: 'Asfalto e terra',
  },
  gps: {
    open: 'Abrir no mapa / GPS',
    leaving: 'Você vai sair do Jalapão Monitor e abrir o app de mapas do seu dispositivo. O trajeto é calculado por ele, não por nós.',
    beforeLeaving: 'Antes de sair',
    roadWarn:
      'Muitos acessos no Jalapão são estrada de areia (4×4). O sinal de celular pode falhar: se puder, baixe o mapa offline no seu app. Confirme o acesso com seu condutor.',
    nameSearch: 'Este link busca pelo nome do lugar, não por um ponto exato.',
    openApp: 'Abrir no app de mapas',
    outsideSite: ' (abre fora deste site)',
    notNow: 'Agora não',
  },
  error: {
    title: 'Situação temporariamente indisponível',
    body:
      'Não foi possível consultar os dados dos atrativos agora. Isso costuma ser passageiro: tente de novo em alguns minutos.',
    retry: 'Tentar de novo',
    queue: 'Ver atrativos',
  },
  notFound: {
    title: 'Página não disponível',
    body: 'Este atrativo não tem página pública no momento.',
    cta: 'Ver todos os atrativos',
  },
  placeType: {
    fervedouro: { singular: 'Fervedouro', plural: 'Fervedouros' },
    cachoeira: { singular: 'Cachoeira', plural: 'Cachoeiras' },
    praia_fluvial: { singular: 'Praia Fluvial', plural: 'Praias Fluviais' },
    barreira_controle: { singular: 'Barreira de Controle', plural: 'Barreiras de Controle' },
    restaurante: { singular: 'Restaurante', plural: 'Restaurantes' },
    pousada: { singular: 'Pousada', plural: 'Pousadas' },
    fazenda: { singular: 'Fazenda', plural: 'Fazendas' },
    chacaras: { singular: 'Chácara', plural: 'Chácaras' },
    loja: { singular: 'Loja', plural: 'Lojas' },
    atrativo_cultural: { singular: 'Atrativo Cultural', plural: 'Atrativos Culturais' },
  } satisfies Record<PlaceType, { singular: string; plural: string }>,
  visitWindow: {
    early_morning: 'Início da manhã',
    morning: 'Manhã',
    afternoon: 'Tarde',
    sunset: 'Fim de tarde, perto do pôr do sol',
    night_exclusive: 'Banho noturno, exclusivo para hóspedes',
    all_day: 'Bom em qualquer horário de funcionamento',
  },
};

export type AtrativosDictionary = typeof pt;

export const ATRATIVOS_I18N: Record<AtrativosLang, AtrativosDictionary> = {
  pt,
  en: {
    common: {
      switcherLabel: 'Choose language',
      languageNames: { pt: 'Portuguese', en: 'English', es: 'Spanish' },
      skipLink: 'Skip to content',
      brandName: 'Jalapão Attractions',
      homeLink: 'Home',
      queueLink: 'Already in line? See your place',
      footerProject:
        'Atrativos do Jalapão — a platform maintained by TrioVia to follow tourist flow and support responsible visits to the territory.',
      footerDisclaimer:
        'Each place’s status comes from records kept by field monitors and is an operational estimate. Times are Brasília time. Photo credits are listed on each page.',
      photoAlt: 'Photo of {title}',
      typeAlt: '{type}: {title}',
      navigation: 'Navigation',
      allAttractions: 'All attractions',
      offersTitle: 'In Jalapão today',
      offersUntil: 'until {time}',
      offersSpots: '{count} informational spots',
      units: {
        banhistas: 'bathers',
        leitos: 'beds',
        lugares: 'places',
        passagens: 'passages',
        pessoas: 'people',
      },
    },
    situation: {
      label: 'Status now',
      srPrefix: 'Status now: ',
      livre: 'Available',
      movimentado: 'Busy',
      lotado: 'Full',
      sem_registro: 'No recent record',
      fechado: 'Closed now',
      updatedAt:
        'Updated at {time} (Brasília time). Refreshes automatically every minute.',
      updateFailed:
        'Could not update. Data from {time} (Brasília time); retrying every minute.',
      lastActivityShort: 'last activity at {time}',
      lastActivityFull: 'Last activity recorded at {time} (Brasília time).',
      noActivityToday: 'No activity recorded today.',
      estimateNote:
        'Data recorded by field monitors. It is an operational estimate, not a booking.',
      inWater: 'In the water now',
      onSite: 'On site now',
      visitLimit: 'visit limit: {limit} {unit}',
      inQueue: 'In line',
      group: 'group',
      groups: 'groups',
      peopleWaitingOne: '{count} person waiting',
      peopleWaiting: '{count} people waiting',
      levelText: {
        livre: 'There is room right now.',
        movimentado: 'The place is busy. There may be a wait.',
        lotado: 'The place is at its visit limit. Wait your turn or come back later.',
        lotadoQuota: 'The daily visit limit has been reached.',
        sem_registro:
          'No activity recorded in the last hour and a half. The place may be unmonitored or closed right now.',
        fechado:
          'The place is outside its registered opening hours and no activity has been recorded.',
      },
    },
    light: {
      title: 'Jalapão by the light of day',
      lead:
        'The same land changes colour from sunrise to sunset. See each place in its own light.',
      untilSunset: '{time} until sunset in Jalapão.',
      nextSunrise: 'Next sunrise in Jalapão: around {time}.',
      sunrise: 'Sunrise',
      highest: 'Sun at its highest',
      sunset: 'Sunset',
      now: 'Light right now',
      note:
        'These are moments, not a one-day itinerary: the places are in different municipalities. Sun times calculated for Mateiros (TO). Confirm access and opening with the place or your guide.',
      phase: {
        amanhecer: 'At sunrise',
        manha: 'In the morning',
        sol_alto: 'With the sun high',
        fim_de_tarde: 'In the late afternoon',
        por_do_sol: 'At sunset',
      },
      line: {
        amanhecer:
          'A steep climb before dawn. From the top, tablelands and palm wetlands.',
        manha:
          'Cool clefts between 12-metre walls, hanging roots and trickles of water.',
        sol_alto: 'As the sun moves, the spring shifts between blue and green.',
        fim_de_tarde: 'Fine orange sand, with the Serra do Espírito Santo behind it.',
        por_do_sol: 'Sandstone arches carved by the wind frame the setting sun.',
      },
    },
    index: {
      heroTitle: 'Discover Jalapão calmly and responsibly',
      heroBody:
        'Fervedouros (spring pools), waterfalls, mountains and dunes of the territory. Check access, hours and — when field monitors record activity — live status to visit calmly and protect the springs.',
      offersNote: 'Notices published by local operators, valid until the time shown.',
      mapTitle: 'Attractions map',
      filterByType: 'Filter by type',
      all: 'All ({count})',
      municipio: 'Municipality',
      allMunicipios: 'All municipalities',
      filter: 'Filter',
      clearFilters: 'Clear filters',
      searchLabel: 'Search by name',
      searchPlaceholder: 'Search attraction (e.g., dunas, japonês)',
      searchClear: 'Clear search',
      noLiveTelemetryBanner:
        'No live monitoring right now. The attractions below may be open as usual — open each page for hours, access and guidance.',
      tabAtrativos: 'Attractions',
      tabHospitality: 'Lodging and dining',
      hospitalityNote: 'Lodging and restaurants on record. This list has no live monitoring.',
      hospitalityEmpty: 'No published places at the moment.',
      hospitalitySearchPlaceholder: 'Search lodging or restaurant',
      hospitalityAllTypes: 'All ({count})',
      hospitalityOpenDetails: 'View details',
      hospitalityNoContact: 'Phone number and rates are not registered on this portal.',
      hospitalityOpenMap: 'Open on map',
      hospitalityMapApprox: 'Opens a search by place name on the map.',
      hospitalityClose: 'Close',
      hospitalityNoResults: 'No lodging or restaurant matches these filters.',
      hospitalityHours: 'Registered hours',
      hospitalityPhone: 'Registered phone',
      hospitalityCountOne: '1 place',
      hospitalityCountMany: '{count} places',
      oneAttraction: '1 attraction',
      manyAttractions: '{count} attractions',
      loadError: 'We could not load the attractions right now. Please try again shortly.',
      noResults: 'No attractions match these filters.',
    },
    map: {
      modeLabel: 'Map mode',
      explore: 'Explore',
      nearMe: 'Near me',
      region: 'Nearby area',
      nearYou: 'Near you (straight-line)',
      orderNote:
        'Ordered by straight-line distance, without road travel time. Listing is not a recommendation.',
      withoutPosition: '{count} attractions without a public position are not in this order.',
      straightKm: '{km} km straight-line',
      hospitalityNearYou: 'Lodging and restaurants near you',
      hospitalityNote: 'Places with their own registered location. No live monitoring.',
      lodging: 'Lodging',
      restaurant: 'Restaurant',
      precision: 'Location on — accuracy of about {meters} m',
      imprecise:
        'Imprecise location (about {km} km): the order may not be exact.',
      processedLocally: 'Processed only in this browser. Nothing is saved.',
      stop: 'Turn off location',
      useLocation: 'Use my location',
      privacyNote: 'Stays on your device (browser): we do not send or store your position.',
      locating: 'Finding your location…',
      denied:
        'You did not allow location access. That’s fine: the map and list stay the same.',
      unavailable:
        'Could not get your location right now (signal or GPS). The map and list stay the same.',
      countAll: '{total} public attractions on the map',
      countPartial: '{shown} of {total} attractions on the map ({without} without public coordinates)',
      seeList: 'See list',
      sameSituation:
        'The map shows the same status as the list. The list includes every attraction, even those without a map position.',
      viewAttraction: 'View attraction',
      regionPick: 'See the area around an attraction',
      regionHelp: 'Shows the public attractions along the same road.',
      regionChoose: 'Choose an attraction',
      regionSubmit: 'See area',
      anchorLabel: 'This attraction — ',
    },
    detail: {
      aboutFallback: 'About this place',
      forWho: 'Who it is for: ',
      photoCredit: 'Photo: {credit}',
      hoursTitle: 'Opening hours',
      hoursNote:
        'Brasília time, as registered by the place. May change on holidays and during the rainy season.',
      bestTimeTitle: 'Best time to visit',
      bestTimeNote:
        'General guidance from the territory’s itineraries. Confirm opening with the place or your guide.',
      responsibleTitle: 'How to visit responsibly',
      inviteTitle: 'Plan your visit',
      gpsUnexact:
        'Search by place name. Confirm the route with your guide: in Jalapão, many access roads are sand tracks.',
      nearbyTitle: 'In this attraction’s area',
      nearbyNoneTitle: 'No other public attraction is registered along this road.',
      nearbyNoneBody:
        'That does not mean there is nothing to see — only that we have no record of other attractions here.',
      seeMap: 'See the Jalapão map',
      nearbyNote: 'Other public attractions along the same road. Listing is not a recommendation.',
      roadKm: '{km} km by road — approx. {minutes} min',
      sandRoadWarn: 'Sand road — check the route with your guide.',
      contentInPortuguese:
        'Content in Portuguese — place descriptions have not been translated yet.',
      ratioWarn: 'The road route is much longer than the straight line.',
      surfaceAreia: 'Sand road (4×4)',
      surfaceTerra: 'Dirt road',
      surfaceAsfalto: 'Asphalt and dirt',
    },
    gps: {
      open: 'Open in maps / GPS',
      leaving: 'You are leaving Jalapão Monitor to open your device’s map app. The route is calculated by that app, not by us.',
      beforeLeaving: 'Before you go',
      roadWarn:
        'Many access roads in Jalapão are sand tracks (4×4). Phone signal can fail: if you can, download the offline map in your app. Confirm access with your guide.',
      nameSearch: 'This link searches by place name, not by an exact point.',
      openApp: 'Open in the maps app',
      outsideSite: ' (opens outside this site)',
      notNow: 'Not now',
    },
    error: {
      title: 'Status temporarily unavailable',
      body:
        'We could not load attraction data right now. This is usually temporary: try again in a few minutes.',
      retry: 'Try again',
      queue: 'See attractions',
    },
    notFound: {
      title: 'Page not available',
      body: 'This attraction does not have a public page at the moment.',
      cta: 'See all attractions',
    },
    placeType: {
      fervedouro: { singular: 'Fervedouro', plural: 'Fervedouros' },
      cachoeira: { singular: 'Waterfall', plural: 'Waterfalls' },
      praia_fluvial: { singular: 'River beach', plural: 'River beaches' },
      barreira_controle: { singular: 'Control point', plural: 'Control points' },
      restaurante: { singular: 'Restaurant', plural: 'Restaurants' },
      pousada: { singular: 'Inn', plural: 'Inns' },
      fazenda: { singular: 'Farm', plural: 'Farms' },
      chacaras: { singular: 'Country house', plural: 'Country houses' },
      loja: { singular: 'Shop', plural: 'Shops' },
      atrativo_cultural: { singular: 'Cultural attraction', plural: 'Cultural attractions' },
    },
    visitWindow: {
      early_morning: 'Early morning',
      morning: 'Morning',
      afternoon: 'Afternoon',
      sunset: 'Late afternoon, near sunset',
      night_exclusive: 'Night swim, guests only',
      all_day: 'Good at any opening time',
    },
  },
  es: {
    common: {
      switcherLabel: 'Elegir idioma',
      languageNames: { pt: 'Portugués', en: 'Inglés', es: 'Español' },
      skipLink: 'Saltar al contenido',
      brandName: 'Atractivos del Jalapão',
      homeLink: 'Inicio',
      queueLink: '¿Ya estás en la fila? Ver tu posición',
      footerProject:
        'Atrativos do Jalapão — plataforma mantenida por TrioVia para seguir el flujo turístico y apoyar la visita responsable al territorio.',
      footerDisclaimer:
        'La situación de cada lugar proviene de los registros de los monitores de campo y es una estimación operativa. Horarios en hora de Brasilia. Créditos de las fotos indicados en cada página.',
      photoAlt: 'Foto de {title}',
      typeAlt: '{type}: {title}',
      navigation: 'Navegación',
      allAttractions: 'Todos los atractivos',
      offersTitle: 'En el Jalapão hoy',
      offersUntil: 'hasta {time}',
      offersSpots: '{count} cupos informativos',
      units: {
        banhistas: 'bañistas',
        leitos: 'camas',
        lugares: 'lugares',
        passagens: 'pasos',
        pessoas: 'personas',
      },
    },
    situation: {
      label: 'Situación ahora',
      srPrefix: 'Situación ahora: ',
      livre: 'Libre',
      movimentado: 'Concurrido',
      lotado: 'Lleno',
      sem_registro: 'Sin registro reciente',
      fechado: 'Cerrado ahora',
      updatedAt:
        'Actualizado a las {time} (hora de Brasilia). Se actualiza solo cada minuto.',
      updateFailed:
        'No fue posible actualizar. Datos de las {time} (hora de Brasilia); reintentando cada minuto.',
      lastActivityShort: 'último movimiento a las {time}',
      lastActivityFull: 'Último movimiento registrado a las {time} (hora de Brasilia).',
      noActivityToday: 'No hay movimiento registrado hoy.',
      estimateNote:
        'Datos registrados por los monitores de campo. Es una estimación operativa, no una reserva.',
      inWater: 'En el agua ahora',
      onSite: 'En el lugar ahora',
      visitLimit: 'límite de visitas: {limit} {unit}',
      inQueue: 'En la fila',
      group: 'grupo',
      groups: 'grupos',
      peopleWaitingOne: '{count} persona esperando',
      peopleWaiting: '{count} personas esperando',
      levelText: {
        livre: 'Hay espacio ahora.',
        movimentado: 'Lugar con movimiento. Puede haber espera.',
        lotado: 'El lugar está en su límite de visitas. Espera tu turno o vuelve más tarde.',
        lotadoQuota: 'Se alcanzó el límite diario de visitas.',
        sem_registro:
          'No hay movimiento registrado en la última hora y media. El lugar puede estar sin monitoreo o cerrado en este momento.',
        fechado:
          'El lugar está fuera del horario de funcionamiento registrado y no hay movimiento registrado.',
      },
    },
    light: {
      title: 'Jalapão según la luz del día',
      lead:
        'La misma tierra cambia de color del amanecer al atardecer. Vea cada lugar con su luz.',
      untilSunset: 'Faltan {time} para la puesta del sol en Jalapão.',
      nextSunrise: 'Próxima salida del sol en Jalapão: alrededor de las {time}.',
      sunrise: 'Salida del sol',
      highest: 'Sol más alto',
      sunset: 'Puesta del sol',
      now: 'Luz de ahora',
      note:
        'Son momentos, no un itinerario de un día: los lugares están en municipios diferentes. Horarios del sol calculados para Mateiros (TO). Confirme acceso y funcionamiento con el lugar o su guía.',
      phase: {
        amanhecer: 'Al salir el sol',
        manha: 'Por la mañana',
        sol_alto: 'Con el sol alto',
        fim_de_tarde: 'Al final de la tarde',
        por_do_sol: 'En la puesta del sol',
      },
      line: {
        amanhecer:
          'Una subida empinada antes del amanecer. Desde lo alto, mesetas y veredas.',
        manha:
          'Grietas frescas entre paredones de 12 metros, raíces colgantes e hilos de agua.',
        sol_alto: 'Según el sol, el agua del manantial cambia entre el azul y el verde.',
        fim_de_tarde: 'Arena fina y anaranjada, con la Serra do Espírito Santo al fondo.',
        por_do_sol:
          'Arcos de arenisca esculpidos por el viento enmarcan la puesta del sol.',
      },
    },
    index: {
      heroTitle: 'Descubre el Jalapão con calma y cuidado',
      heroBody:
        'Fervedouros (pozas de manantial), cascadas, sierras y dunas del territorio. Consulta acceso, horarios y — cuando haya registro de los monitores — la situación en tiempo real para visitar con calma y proteger los manantiales.',
      offersNote: 'Avisos declarados por los locales, válidos hasta el horario indicado.',
      mapTitle: 'Mapa de los atractivos',
      filterByType: 'Filtrar por tipo',
      all: 'Todos ({count})',
      municipio: 'Municipio',
      allMunicipios: 'Todos los municipios',
      filter: 'Filtrar',
      clearFilters: 'Limpiar filtros',
      searchLabel: 'Buscar por nombre',
      searchPlaceholder: 'Buscar atractivo (ej.: dunas, japonês)',
      searchClear: 'Limpiar búsqueda',
      noLiveTelemetryBanner:
        'Sin monitoreo en vivo por ahora. Los atractivos siguientes pueden estar abiertos normalmente — abre cada página para horarios, acceso y orientaciones.',
      tabAtrativos: 'Atractivos',
      tabHospitality: 'Alojamiento y gastronomía',
      hospitalityNote: 'Alojamientos y restaurantes registrados. Esta lista no tiene monitoreo en vivo.',
      hospitalityEmpty: 'Ningún establecimiento publicado por ahora.',
      hospitalitySearchPlaceholder: 'Buscar alojamiento o restaurante',
      hospitalityAllTypes: 'Todos ({count})',
      hospitalityOpenDetails: 'Ver información',
      hospitalityNoContact: 'Teléfono y tarifas no registrados en este portal.',
      hospitalityOpenMap: 'Abrir en el mapa',
      hospitalityMapApprox: 'Abre búsqueda por nombre del establecimiento en el mapa.',
      hospitalityClose: 'Cerrar',
      hospitalityNoResults: 'Ningún alojamiento o restaurante coincide con estos filtros.',
      hospitalityHours: 'Horario registrado',
      hospitalityPhone: 'Teléfono registrado',
      hospitalityCountOne: '1 establecimiento',
      hospitalityCountMany: '{count} establecimientos',
      oneAttraction: '1 atractivo',
      manyAttractions: '{count} atractivos',
      loadError: 'No fue posible cargar los atractivos ahora. Intenta de nuevo en un momento.',
      noResults: 'Ningún atractivo coincide con estos filtros.',
    },
    map: {
      modeLabel: 'Modo del mapa',
      explore: 'Explorar',
      nearMe: 'Cerca de mí',
      region: 'En la zona',
      nearYou: 'Cerca de ti (en línea recta)',
      orderNote:
        'Orden por distancia en línea recta, sin tiempo por carretera. Listar no es recomendar.',
      withoutPosition: '{count} atractivos sin posición pública no entran en este orden.',
      straightKm: '{km} km en línea recta',
      hospitalityNearYou: 'Alojamientos y restaurantes cerca de ti',
      hospitalityNote: 'Establecimientos con ubicación propia registrada. Sin monitoreo en vivo.',
      lodging: 'Alojamiento',
      restaurant: 'Restaurante',
      precision: 'Ubicación activada — precisión de unos {meters} m',
      imprecise:
        'Ubicación imprecisa (unos {km} km): el orden puede no ser exacto.',
      processedLocally: 'Procesada solo en este navegador. No se guarda nada.',
      stop: 'Desactivar ubicación',
      useLocation: 'Usar mi ubicación',
      privacyNote: 'Se queda en tu dispositivo (navegador): no enviamos ni guardamos tu posición.',
      locating: 'Buscando tu ubicación…',
      denied:
        'No permitiste el acceso a la ubicación. No pasa nada: el mapa y la lista siguen iguales.',
      unavailable:
        'No fue posible obtener tu ubicación ahora (señal o GPS). El mapa y la lista siguen iguales.',
      countAll: '{total} atractivos públicos en el mapa',
      countPartial: '{shown} de {total} atractivos en el mapa ({without} sin coordenada pública)',
      seeList: 'Ver lista',
      sameSituation:
        'El mapa muestra la misma situación que la lista. La lista incluye todos los atractivos, también los que no tienen posición en el mapa.',
      viewAttraction: 'Ver atractivo',
      regionPick: 'Ver la zona de un atractivo',
      regionHelp: 'Muestra los atractivos públicos del mismo corredor de carretera.',
      regionChoose: 'Elige un atractivo',
      regionSubmit: 'Ver zona',
      anchorLabel: 'Este atractivo — ',
    },
    detail: {
      aboutFallback: 'Sobre el lugar',
      forWho: 'Para quién: ',
      photoCredit: 'Foto: {credit}',
      hoursTitle: 'Horario de funcionamiento',
      hoursNote:
        'Hora de Brasilia, según el registro del lugar. Puede cambiar en feriados y en la temporada de lluvias.',
      bestTimeTitle: 'Mejor horario',
      bestTimeNote:
        'Indicación general de los itinerarios del territorio. Confirma el funcionamiento con el lugar o con tu guía.',
      responsibleTitle: 'Cómo visitar con responsabilidad',
      inviteTitle: 'Planifica tu visita',
      gpsUnexact:
        'Búsqueda por nombre del lugar. Confirma el camino con tu guía: en el Jalapão, muchos accesos son por caminos de arena.',
      nearbyTitle: 'En la zona de este atractivo',
      nearbyNoneTitle: 'No hay otro atractivo público registrado en este corredor de carretera.',
      nearbyNoneBody:
        'Eso no significa que no haya nada que ver; solo que no tenemos registro de otros atractivos aquí.',
      seeMap: 'Ver el mapa del Jalapão',
      nearbyNote: 'Otros atractivos públicos del mismo corredor de carretera. Listarlos no es recomendarlos.',
      roadKm: '{km} km por carretera — aprox. {minutes} min',
      sandRoadWarn: 'Camino de arena — confirma la ruta con tu guía.',
      contentInPortuguese:
        'Contenido en portugués: las descripciones de los lugares aún no están traducidas.',
      ratioWarn: 'El camino por carretera es bastante más largo que la línea recta.',
      surfaceAreia: 'Camino de arena (4×4)',
      surfaceTerra: 'Camino de tierra',
      surfaceAsfalto: 'Asfalto y tierra',
    },
    gps: {
      open: 'Abrir en mapas / GPS',
      leaving: 'Vas a salir de Jalapão Monitor y abrir la app de mapas de tu dispositivo. La ruta la calcula esa app, no nosotros.',
      beforeLeaving: 'Antes de salir',
      roadWarn:
        'Muchos accesos en el Jalapão son caminos de arena (4×4). La señal del celular puede fallar: si puedes, descarga el mapa sin conexión en tu app. Confirma el acceso con tu guía.',
      nameSearch: 'Este enlace busca por el nombre del lugar, no por un punto exacto.',
      openApp: 'Abrir en la app de mapas',
      outsideSite: ' (se abre fuera de este sitio)',
      notNow: 'Ahora no',
    },
    error: {
      title: 'Situación temporalmente no disponible',
      body:
        'No fue posible consultar los datos de los atractivos ahora. Suele ser pasajero: intenta de nuevo en unos minutos.',
      retry: 'Intentar de nuevo',
      queue: 'Ver atractivos',
    },
    notFound: {
      title: 'Página no disponible',
      body: 'Este atractivo no tiene página pública por el momento.',
      cta: 'Ver todos los atractivos',
    },
    placeType: {
      fervedouro: { singular: 'Fervedouro', plural: 'Fervedouros' },
      cachoeira: { singular: 'Cascada', plural: 'Cascadas' },
      praia_fluvial: { singular: 'Playa fluvial', plural: 'Playas fluviales' },
      barreira_controle: { singular: 'Control de acceso', plural: 'Controles de acceso' },
      restaurante: { singular: 'Restaurante', plural: 'Restaurantes' },
      pousada: { singular: 'Posada', plural: 'Posadas' },
      fazenda: { singular: 'Hacienda', plural: 'Haciendas' },
      chacaras: { singular: 'Chácara', plural: 'Chácaras' },
      loja: { singular: 'Tienda', plural: 'Tiendas' },
      atrativo_cultural: { singular: 'Atractivo cultural', plural: 'Atractivos culturales' },
    },
    visitWindow: {
      early_morning: 'Primeras horas de la mañana',
      morning: 'Mañana',
      afternoon: 'Tarde',
      sunset: 'Final de la tarde, cerca del atardecer',
      night_exclusive: 'Baño nocturno, solo para huéspedes',
      all_day: 'Bueno en cualquier horario de funcionamiento',
    },
  },
};

export function isAtrativosLang(value: unknown): value is AtrativosLang {
  return value === 'pt' || value === 'en' || value === 'es';
}

/** Primeira língua suportada de um language tag (`pt-BR`, `en-US`, `es-419`). */
export function langFromLanguageTag(tag: string | null | undefined): AtrativosLang | null {
  const normalized = (tag ?? '').trim().toLowerCase();
  if (normalized.startsWith('pt')) return 'pt';
  if (normalized.startsWith('en')) return 'en';
  if (normalized.startsWith('es')) return 'es';
  return null;
}

/**
 * Cookie válido vence; sem ele, o primeiro idioma suportado do
 * `Accept-Language`; sem nada reconhecível, português (referência editorial).
 */
export function resolveAtrativosLang(
  cookieValue: string | null | undefined,
  acceptLanguage: string | null | undefined,
): AtrativosLang {
  if (isAtrativosLang(cookieValue)) return cookieValue;
  for (const part of (acceptLanguage ?? '').split(',')) {
    const lang = langFromLanguageTag(part.split(';')[0]);
    if (lang) return lang;
  }
  return 'pt';
}

export function atrativosLocale(lang: AtrativosLang): string {
  return lang === 'pt' ? 'pt-BR' : lang;
}

export function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match,
  );
}

export function formatAtrativosKm(value: number, lang: AtrativosLang): string {
  return new Intl.NumberFormat(atrativosLocale(lang), {
    maximumFractionDigits: 1,
  }).format(value);
}

/** Rótulo de unidade de visitação vindo de `PLACE_TYPE_CONFIG` (já em PT). */
export function atrativosUnitLabel(t: AtrativosDictionary, unitPt: string): string {
  return (t.common.units as Record<string, string>)[unitPt] ?? unitPt;
}
