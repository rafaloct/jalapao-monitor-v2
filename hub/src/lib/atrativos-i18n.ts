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
  index: {
    heroTitle: 'Descubra o Jalapão com calma e cuidado',
    heroBody:
      'Fervedouros, cachoeiras, serras e dunas do território. Veja como está cada lugar agora e escolha visitar quando houver espaço: isso protege as nascentes e melhora a sua experiência.',
    offersNote: 'Avisos declarados pelos locais, válidos até o horário indicado.',
    mapTitle: 'Mapa dos atrativos',
    filterByType: 'Filtrar por tipo',
    all: 'Todos ({count})',
    municipio: 'Município',
    allMunicipios: 'Todos os municípios',
    filter: 'Filtrar',
    clearFilters: 'Limpar filtros',
    tabAtrativos: 'Atrativos',
    tabHospitality: 'Hospedagem e gastronomia',
    hospitalityNote: 'Pousadas e restaurantes cadastrados. Esta lista não tem monitoramento ao vivo.',
    hospitalityEmpty: 'Nenhum estabelecimento publicado no momento.',
    oneAttraction: '1 atrativo',
    manyAttractions: '{count} atrativos',
    loadError: 'Não foi possível carregar os atrativos agora. Tente novamente em instantes.',
    noResults: 'Nenhum atrativo com esses filtros.',
  },
  map: {
    modeLabel: 'Modo do mapa',
    explore: 'Explorar',
    nearMe: 'Perto de mim',
    region: 'Na região',
    nearYou: 'Perto de você',
    orderNote:
      'Ordem por distância em linha reta, não por estrada. Listar não é recomendar.',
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
    privacyNote: 'Fica só no seu celular: não enviamos nem guardamos a sua posição.',
    locating: 'Procurando sua localização…',
    denied:
      'Você não permitiu o acesso à localização. Tudo bem: o mapa e a lista seguem iguais.',
    unavailable:
      'Não foi possível obter sua localização agora (sinal ou GPS). O mapa e a lista seguem iguais.',
    countAll: '{total} atrativos públicos no mapa',
    countPartial: '{shown} de {total} atrativos têm localização pública no mapa',
    seeList: 'Ver lista',
    sameSituation:
      'O mapa mostra a mesma situação da lista. A lista traz todos os atrativos, inclusive os sem posição no mapa.',
    viewAttraction: 'Ver atrativo',
    regionPick: 'Ver a região de um atrativo',
    regionHelp: 'Mostra os atrativos públicos do mesmo corredor de estrada.',
    regionChoose: 'Escolha um atrativo',
    regionSubmit: 'Ver região',
    anchorLabel: 'Este atrativo — ',
    territoryMap: 'Mapa do território',
    legendButton: 'Legenda',
    layersButton: 'Camadas',
    legendRoads: 'Estradas',
    legendDirt: 'Terra',
    legendSand: 'Areia (4×4)',
    legendAsphalt: 'Asfalto',
    legendParkBoundary: 'Divisa do Parque Estadual',
    legendSituation: 'Situação (a mesma da lista)',
    legendEstimate: 'Estimativa operacional, não uma reserva.',
    layersBase: 'Base',
    layersOverlays: 'Sobreposições',
    layerRoads: 'Estradas por superfície',
    layerBoundary: 'Divisa do parque',
    layerAttractions: 'Atrativos',
    layerHospitality: 'Hospedagem e gastronomia',
    you: 'Você',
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
    roadUnavailable: 'Tempo pela estrada indisponível',
    ratioWarn: 'O caminho pela estrada é bem maior que a linha reta.',
    matrixWarn: 'Trecho da matriz viária em revisão (distância menor que a linha reta).',
    surfaceAreia: 'Estrada de areia (4×4)',
    surfaceTerra: 'Estrada de terra',
    surfaceAsfalto: 'Asfalto e terra',
  },
  gps: {
    open: 'Abrir no GPS do celular',
    leaving: 'Você vai sair do Jalapão Monitor e abrir o app de mapas do seu celular. O trajeto é calculado por ele, não por nós.',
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
    index: {
      heroTitle: 'Discover Jalapão calmly and responsibly',
      heroBody:
        'Fervedouros (spring pools), waterfalls, mountains and dunes of the territory. See how each place is right now and choose to visit when there is room: this protects the springs and improves your experience.',
      offersNote: 'Notices published by local operators, valid until the time shown.',
      mapTitle: 'Attractions map',
      filterByType: 'Filter by type',
      all: 'All ({count})',
      municipio: 'Municipality',
      allMunicipios: 'All municipalities',
      filter: 'Filter',
      clearFilters: 'Clear filters',
      tabAtrativos: 'Attractions',
    tabHospitality: 'Lodging and dining',
    hospitalityNote: 'Lodging and restaurants on record. This list has no live monitoring.',
    hospitalityEmpty: 'No published places at the moment.',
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
      nearYou: 'Near you',
      orderNote:
        'Ordered by straight-line distance, not by road. Listing is not a recommendation.',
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
      privacyNote: 'Stays on your phone: we do not send or store your position.',
      locating: 'Finding your location…',
      denied:
        'You did not allow location access. That’s fine: the map and list stay the same.',
      unavailable:
        'Could not get your location right now (signal or GPS). The map and list stay the same.',
      countAll: '{total} public attractions on the map',
      countPartial: '{shown} of {total} attractions have a public location on the map',
      seeList: 'See list',
      sameSituation:
        'The map shows the same status as the list. The list includes every attraction, even those without a map position.',
      viewAttraction: 'View attraction',
      regionPick: 'See the area around an attraction',
      regionHelp: 'Shows the public attractions along the same road.',
      regionChoose: 'Choose an attraction',
      regionSubmit: 'See area',
      anchorLabel: 'This attraction — ',
    territoryMap: 'Territory map',
    legendButton: 'Legend',
    layersButton: 'Layers',
    legendRoads: 'Roads',
    legendDirt: 'Dirt',
    legendSand: 'Sand (4×4)',
    legendAsphalt: 'Paved',
    legendParkBoundary: 'State Park boundary',
    legendSituation: 'Status (same as the list)',
    legendEstimate: 'Operational estimate, not a reservation.',
    layersBase: 'Base',
    layersOverlays: 'Overlays',
    layerRoads: 'Roads by surface',
    layerBoundary: 'Park boundary',
    layerAttractions: 'Attractions',
    layerHospitality: 'Lodging and food',
    you: 'You',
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
      roadUnavailable: 'Road time unavailable',
      ratioWarn: 'The road route is much longer than the straight line.',
      matrixWarn: 'Road network segment under review (distance shorter than the straight line).',
      surfaceAreia: 'Sand road (4×4)',
      surfaceTerra: 'Dirt road',
      surfaceAsfalto: 'Asphalt and dirt',
    },
    gps: {
      open: 'Open in phone maps',
      leaving: 'You are leaving Jalapão Monitor to open your phone’s map app. The route is calculated by that app, not by us.',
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
    index: {
      heroTitle: 'Descubre el Jalapão con calma y cuidado',
      heroBody:
        'Fervedouros (pozas de manantial), cascadas, sierras y dunas del territorio. Mira cómo está cada lugar ahora y elige visitar cuando haya espacio: eso protege los manantiales y mejora tu experiencia.',
      offersNote: 'Avisos declarados por los locales, válidos hasta el horario indicado.',
      mapTitle: 'Mapa de los atractivos',
      filterByType: 'Filtrar por tipo',
      all: 'Todos ({count})',
      municipio: 'Municipio',
      allMunicipios: 'Todos los municipios',
      filter: 'Filtrar',
      clearFilters: 'Limpiar filtros',
      tabAtrativos: 'Atractivos',
    tabHospitality: 'Alojamiento y gastronomía',
    hospitalityNote: 'Alojamientos y restaurantes registrados. Esta lista no tiene monitoreo en vivo.',
    hospitalityEmpty: 'Ningún establecimiento publicado por ahora.',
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
      nearYou: 'Cerca de ti',
      orderNote:
        'Orden por distancia en línea recta, no por carretera. Listar no es recomendar.',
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
      privacyNote: 'Se queda en tu celular: no enviamos ni guardamos tu posición.',
      locating: 'Buscando tu ubicación…',
      denied:
        'No permitiste el acceso a la ubicación. No pasa nada: el mapa y la lista siguen iguales.',
      unavailable:
        'No fue posible obtener tu ubicación ahora (señal o GPS). El mapa y la lista siguen iguales.',
      countAll: '{total} atractivos públicos en el mapa',
      countPartial: '{shown} de {total} atractivos tienen ubicación pública en el mapa',
      seeList: 'Ver lista',
      sameSituation:
        'El mapa muestra la misma situación que la lista. La lista incluye todos los atractivos, también los que no tienen posición en el mapa.',
      viewAttraction: 'Ver atractivo',
      regionPick: 'Ver la zona de un atractivo',
      regionHelp: 'Muestra los atractivos públicos del mismo corredor de carretera.',
      regionChoose: 'Elige un atractivo',
      regionSubmit: 'Ver zona',
      anchorLabel: 'Este atractivo — ',
    territoryMap: 'Mapa del territorio',
    legendButton: 'Leyenda',
    layersButton: 'Capas',
    legendRoads: 'Caminos',
    legendDirt: 'Tierra',
    legendSand: 'Arena (4×4)',
    legendAsphalt: 'Asfalto',
    legendParkBoundary: 'Límite del Parque Estatal',
    legendSituation: 'Situación (la misma de la lista)',
    legendEstimate: 'Estimación operativa, no una reserva.',
    layersBase: 'Base',
    layersOverlays: 'Superposiciones',
    layerRoads: 'Caminos por superficie',
    layerBoundary: 'Límite del parque',
    layerAttractions: 'Atractivos',
    layerHospitality: 'Hospedaje y gastronomía',
    you: 'Tú',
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
      roadUnavailable: 'Tiempo por carretera no disponible',
      ratioWarn: 'El camino por carretera es bastante más largo que la línea recta.',
      matrixWarn: 'Tramo de la red vial en revisión (distancia menor que la línea recta).',
      surfaceAreia: 'Camino de arena (4×4)',
      surfaceTerra: 'Camino de tierra',
      surfaceAsfalto: 'Asfalto y tierra',
    },
    gps: {
      open: 'Abrir en el GPS del celular',
      leaving: 'Vas a salir de Jalapão Monitor y abrir la app de mapas de tu celular. La ruta la calcula esa app, no nosotros.',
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
