/**
 * i18n da experiência pública da fila (`/fila`, `/fila/[token]`).
 *
 * Módulo puro. O idioma é o do site inteiro (cookie `atrativos-lang`, depois
 * `Accept-Language`), resolvido no servidor e entregue por
 * `AtrativosLangProvider`; os componentes leem por `useFilaLang`
 * (`components/fila/useFilaLang.ts`).
 *
 * Também é a casa dos rótulos do mapa territorial (`TERRITORY_MAP_I18N`),
 * compartilhados pela fila e pela TWA de `/atrativos` (#268): quem renderiza
 * o mapa passa os rótulos do idioma da página; sem prop, o mapa fala PT
 * (painel/TV).
 */

import type { SituationLevel } from './public-attractions';
import type { RoadSurface } from './types';

export type FilaLang = 'pt' | 'en' | 'es';

export const FILA_LANGS: readonly FilaLang[] = ['pt', 'en', 'es'];
/** Chave antiga (antes do cookie único): lida uma vez para não perder a escolha de quem já usava a fila. */
export const FILA_LANG_STORAGE_KEY = 'fila-lang';

/**
 * Português é a referência editorial da experiência pública. Os contadores
 * da fila usam plural de verdade ("1 grupo", "2 grupos"), como em EN/ES.
 */
const ptDictionary = {
  // Toggle de idioma
  languageSwitcherLabel: 'Escolher idioma',
  languagePortuguese: 'Português',
  languageEnglish: 'Inglês',
  languageSpanish: 'Espanhol',

  // Estados gerais da página de status
  loading: 'Consultando sua posição…',
  notFoundTitle: 'Grupo não encontrado',
  notFoundBody:
    'Confira o código do ticket ou peça ajuda ao monitor do atrativo.',
  notFoundCta: 'Buscar por código',
  attractionFallback: 'Atrativo',
  groupLabel: 'Grupo {code}',
  brandFooter: 'Jalapão Monitor · Território do Jalapão',
  footerOwnerLink: 'É dono de atrativo? Conheça o sistema →',
  footerAttractionsLink: 'Ver a situação dos atrativos agora →',

  // Status público do ticket
  statusQueued: 'Na fila',
  statusVisiting: 'Na água',
  statusExited: 'Concluído',
  statusUnknown: 'Situação não confirmada',
  statusUnknownBody: 'Não encontramos seu grupo na fila de hoje. Confirme na entrada do atrativo.',

  // Cartão de posição
  yourPosition: 'Sua posição',
  next: 'Você é o próximo!',
  groupsAheadOne: '{count} grupo à frente',
  groupsAheadOther: '{count} grupos à frente',
  peopleAheadOne: '{count} pessoa',
  peopleAheadOther: '{count} pessoas',
  queueMoving:
    'A fila está andando — você já avançou {count} {positionWord}',
  positionSingular: 'posição',
  positionPlural: 'posições',
  estimatedWait: 'Espera estimada',
  eventsToday: 'Hoje no atrativo',
  offersToday: 'No Jalapão hoje',
  notifyMe: 'Avisar quando chegar minha vez',
  notifyOn: 'Aviso ativado. Mantenha esta página aberta para ser avisado.',
  notifyExplainPush:
    'Avisamos neste aparelho quando faltarem até 2 grupos, quando você for o próximo e quando seu grupo for chamado — mesmo com a página fechada. A notificação não leva seu nome nem dado pessoal, e você pode desativar quando quiser.',
  notifyExplainLocal:
    'Avisamos nesta página quando faltarem até 2 grupos, quando você for o próximo e quando seu grupo entrar. Mantenha a página aberta: sem ela, não há aviso.',
  notifyPushOn: 'Aviso ativado neste aparelho — pode fechar a página.',
  notifyOff: 'Desativar avisos',
  notifyError: 'Não deu para ativar o aviso agora. Mantenha esta página aberta.',
  connectionErrorTitle: 'Não foi possível consultar agora',
  connectionErrorBody: 'Sem conexão com o servidor. Verifique o sinal e tente de novo.',
  retry: 'Tentar de novo',
  offlineSince: 'Sem conexão desde {time}. Posição das {data}.',
  lookupPlacesError: 'Não foi possível carregar a lista de atrativos.',
  lookupNoPlaces: 'Nenhum fervedouro com fila ativa agora. Confira a situação dos atrativos ou peça ajuda ao monitor.',
  lookupNoQueueToday: 'sem fila registrada hoje',
  autoRefresh: 'Atualiza automaticamente a cada 20 s',

  // Notificações da virada de estado
  notificationInWater: 'Seu grupo entrou na água. Bom banho!',
  notificationNext: 'Você é o próximo da fila — dirija-se à entrada.',
  notificationGroupsAheadOne: 'Falta {count} grupo na sua frente.',
  notificationGroupsAheadOther: 'Faltam {count} grupos na sua frente.',

  // Lookup por código + atrativo
  lookupTitle: 'Sua posição na fila',
  lookupSubtitle: 'Digite o código impresso no seu ticket de entrada.',
  lookupCodeLabel: 'Código do grupo',
  lookupPlaceLabel: 'Atrativo',
  lookupSelectPlaceholder: 'Selecionar…',
  lookupInvalidCode: 'Digite o código do ticket (ex.: G-042 ou 42).',
  lookupChoosePlace: 'Escolha o atrativo.',
  lookupNotFound: 'Código não encontrado para hoje neste atrativo.',
  lookupConnectionError: 'Falha de conexão — tente de novo.',
  lookupSubmitting: 'Buscando…',
  lookupSubmit: 'Ver minha posição',

  // Bloco de proximidade regional
  regionNow: 'Na região agora',
  whereNext: 'Para onde agora',
  flowCalm: 'tranquilo',
  flowModerate: 'moderado',
  flowBusy: 'movimentado',
  flowAtLimit: 'no limite',
  flowUnknown: 'sem capacidade cadastrada',
  situationLivre: 'Livre',
  situationMovimentado: 'Movimentado',
  situationLotado: 'Lotado',
  situationSemRegistro: 'Sem registro recente',
  situationFechado: 'Fechado agora',
  straightLine: 'em linha reta',
  byRoad: 'pela estrada — aprox.',
  sandRoadWarn: 'Estrada de areia — confirme o caminho com o condutor.',
  stateOpen: 'Aberto',
  stateFull: 'Lotado',
  stateClosed: 'Entrada encerrada',
  statePaused: 'Pausado',
  stateUnknown: 'Sem dados',
  surfaceSand4x4: 'estrada de areia',
  surfaceDirt: 'terra batida',
  surfaceMixedAsphalt: 'asfalto misto',
  estimateSuffix: '(estimativa)',
  guestsOnly: 'exclusivo hóspedes',
  windowEntryUntil: 'entrada até {time}',
  windowNightExclusive: 'banho noturno — só hóspedes',
  mapHint:
    'O ponto azul é onde você está. Toque num marcador para achar na lista.',
  metaTitle: 'Jalapão Monitor — Sua posição na fila',
  metaDescription:
    'Acompanhe a posição do seu grupo na fila do atrativo e a estimativa de espera em tempo real (horário de Brasília).',
  offerUntil: 'até {time}',
  offerSpots: '{count} vagas informativas',
  viewAttractionPage: 'Ver página do atrativo',
  eventsOriginalNote: 'Programação publicada pelo local em português.',
  clusterMateirosFervedouros: 'Corredor de fervedouros de Mateiros',
  clusterMateirosDunas: 'Dunas e Parque Estadual do Jalapão',
  clusterSaoFelix: 'São Félix e fervedouros do sul',
  clusterLizarda: 'APA Rio Novo e norte de Lizarda',
  clusterPonteAlta: 'Ponte Alta e cânions',
  clusterNovoAcordo: 'Novo Acordo e retorno do Rio Sono',
  clusterTaquarucu: 'Taquaruçu e P.E. da Serra de Taquaruçu',
  regionFootnote:
    'Tempos em estrada 4x4 a partir daqui. Painel informativo — a entrada em cada atrativo depende da lotação na chegada.',
};

/** Dicionário tipado: EN/ES precisam ter exatamente as chaves do PT. */
export type FilaDictionary = {
  [K in keyof typeof ptDictionary]: string;
};

export const FILA_I18N: Record<FilaLang, FilaDictionary> = {
  pt: ptDictionary,

  en: {
    languageSwitcherLabel: 'Choose language',
    languagePortuguese: 'Portuguese',
    languageEnglish: 'English',
    languageSpanish: 'Spanish',

    loading: 'Checking your place in line…',
    notFoundTitle: 'Group not found',
    notFoundBody:
      'Check the code on your ticket or ask a staff member at the attraction for help.',
    notFoundCta: 'Search by code',
    attractionFallback: 'Attraction',
    groupLabel: 'Group {code}',
    brandFooter: 'Jalapão Monitor · Jalapão Territory',
    footerOwnerLink: 'Own an attraction? See how it works →',
    footerAttractionsLink: 'See how busy each attraction is now →',

    statusQueued: 'In line',
    statusVisiting: 'In the water',
    statusExited: 'All done',
    statusUnknown: 'Status not confirmed',
    statusUnknownBody: "We couldn't find your group in today's line. Please check at the attraction entrance.",

    yourPosition: 'Your place in line',
    next: "You're next!",
    groupsAheadOne: '{count} group ahead',
    groupsAheadOther: '{count} groups ahead',
    peopleAheadOne: '{count} person',
    peopleAheadOther: '{count} people',
    queueMoving:
      "The line is moving — you've already moved up {count} {positionWord}",
    positionSingular: 'place',
    positionPlural: 'places',
    estimatedWait: 'Estimated wait',
    eventsToday: 'Today at the attraction',
    offersToday: 'In Jalapão today',
    notifyMe: "Let me know when it's my turn",
    notifyOn: 'Notifications are on. Keep this page open to be alerted.',
    notifyExplainPush:
      'We will notify this device when 2 or fewer groups are ahead, when you are next, and when your group is called — even with the page closed. The notification carries no name or personal data, and you can turn it off anytime.',
    notifyExplainLocal:
      'We will alert you on this page when 2 or fewer groups are ahead, when you are next, and when your group goes in. Keep the page open: without it, there is no alert.',
    notifyPushOn: 'Notifications are on for this device — you can close the page.',
    notifyOff: 'Turn off notifications',
    notifyError: "Couldn't turn notifications on right now. Keep this page open.",
    connectionErrorTitle: "Couldn't check right now",
    connectionErrorBody: 'No connection to the server. Check your signal and try again.',
    retry: 'Try again',
    offlineSince: 'No connection since {time}. Position as of {data}.',
    lookupPlacesError: "Couldn't load the list of attractions.",
    lookupNoPlaces: 'No spring pool has an active line right now. Check the attractions page or ask a staff member for help.',
    lookupNoQueueToday: 'no line recorded today',
    autoRefresh: 'Updates automatically every 20 s',

    notificationInWater: 'Your group is in the water. Enjoy your swim!',
    notificationNext: "You're next in line — please head to the entrance.",
    notificationGroupsAheadOne: '{count} group is ahead of you.',
    notificationGroupsAheadOther: '{count} groups are ahead of you.',

    lookupTitle: 'Your place in line',
    lookupSubtitle: 'Enter the code printed on your ticket.',
    lookupCodeLabel: 'Group code',
    lookupPlaceLabel: 'Attraction',
    lookupSelectPlaceholder: 'Select…',
    lookupInvalidCode: 'Enter the code on your ticket (e.g., G-042 or 42).',
    lookupChoosePlace: 'Choose the attraction.',
    lookupNotFound:
      "We couldn't find that code for today at this attraction.",
    lookupConnectionError: 'Connection problem — please try again.',
    lookupSubmitting: 'Searching…',
    lookupSubmit: 'See my place in line',

    regionNow: 'Nearby right now',
    whereNext: 'Where to next?',
    flowCalm: 'quiet',
    flowModerate: 'moderate',
    flowBusy: 'busy',
    flowAtLimit: 'at capacity',
  flowUnknown: 'capacity not registered',
    situationLivre: 'Room available',
    situationMovimentado: 'Busy',
    situationLotado: 'Full',
    situationSemRegistro: 'No recent record',
    situationFechado: 'Closed now',
    straightLine: 'in a straight line',
    byRoad: 'by road — approx.',
    sandRoadWarn: 'Sand road — check the route with your guide.',
    stateOpen: 'Open',
    stateFull: 'Full',
    stateClosed: 'Entry closed',
    statePaused: 'Paused',
    stateUnknown: 'No data',
    surfaceSand4x4: 'sand road',
    surfaceDirt: 'dirt road',
    surfaceMixedAsphalt: 'partly paved road',
    estimateSuffix: '(estimate)',
    guestsOnly: 'guests only',
    windowEntryUntil: 'entry until {time}',
    windowNightExclusive: 'night swim — guests only',
    mapHint:
      'The blue dot is where you are. Tap a marker to find it in the list.',
    metaTitle: 'Jalapão Monitor — Your place in line',
    metaDescription:
      'Follow your group’s place in the attraction’s line and the estimated wait in real time (Brasília time).',
    offerUntil: 'until {time}',
    offerSpots: '{count} informational spots',
    viewAttractionPage: 'View the attraction’s page',
    eventsOriginalNote: 'Programme published by the venue in Portuguese.',
    clusterMateirosFervedouros: 'Mateiros spring pool corridor',
    clusterMateirosDunas: 'Dunes and Jalapão State Park',
    clusterSaoFelix: 'São Félix and the southern spring pools',
    clusterLizarda: 'Rio Novo protected area and north of Lizarda',
    clusterPonteAlta: 'Ponte Alta and the canyons',
    clusterNovoAcordo: 'Novo Acordo and the Rio Sono return route',
    clusterTaquarucu: 'Taquaruçu and Serra de Taquaruçu State Park',
    regionFootnote:
      'Travel times are for 4x4 roads from here. This panel is for information only — entry to each attraction depends on capacity when you arrive.',
  },

  es: {
    languageSwitcherLabel: 'Elegir idioma',
    languagePortuguese: 'Portugués',
    languageEnglish: 'Inglés',
    languageSpanish: 'Español',

    loading: 'Consultando tu lugar en la fila…',
    notFoundTitle: 'Grupo no encontrado',
    notFoundBody:
      'Revisa el código del ticket o pide ayuda al personal del atractivo.',
    notFoundCta: 'Buscar por código',
    attractionFallback: 'Atractivo',
    groupLabel: 'Grupo {code}',
    brandFooter: 'Jalapão Monitor · Territorio del Jalapão',
    footerOwnerLink: '¿Tienes un atractivo? Conoce el sistema →',
    footerAttractionsLink: 'Ver la situación de los atractivos ahora →',

    statusQueued: 'En la fila',
    statusVisiting: 'En el agua',
    statusExited: 'Completado',
    statusUnknown: 'Situación no confirmada',
    statusUnknownBody: 'No encontramos tu grupo en la fila de hoy. Confírmalo en la entrada del atractivo.',

    yourPosition: 'Tu lugar en la fila',
    next: '¡Es tu turno!',
    groupsAheadOne: '{count} grupo por delante',
    groupsAheadOther: '{count} grupos por delante',
    peopleAheadOne: '{count} persona',
    peopleAheadOther: '{count} personas',
    queueMoving:
      'La fila está avanzando — ya avanzaste {count} {positionWord}',
    positionSingular: 'posición',
    positionPlural: 'posiciones',
    estimatedWait: 'Espera estimada',
    eventsToday: 'Hoy en el atractivo',
    offersToday: 'Hoy en el Jalapão',
    notifyMe: 'Avísame cuando llegue mi turno',
    notifyOn: 'Aviso activado. Mantén esta página abierta para recibir el aviso.',
    notifyExplainPush:
      'Avisaremos en este dispositivo cuando queden hasta 2 grupos, cuando seas el siguiente y cuando tu grupo sea llamado — incluso con la página cerrada. La notificación no lleva tu nombre ni datos personales, y puedes desactivarla cuando quieras.',
    notifyExplainLocal:
      'Avisaremos en esta página cuando queden hasta 2 grupos, cuando seas el siguiente y cuando tu grupo entre. Mantén la página abierta: sin ella, no hay aviso.',
    notifyPushOn: 'Aviso activado en este dispositivo — puedes cerrar la página.',
    notifyOff: 'Desactivar avisos',
    notifyError: 'No se pudo activar el aviso ahora. Mantén esta página abierta.',
    connectionErrorTitle: 'No fue posible consultar ahora',
    connectionErrorBody: 'Sin conexión con el servidor. Revisa la señal e inténtalo de nuevo.',
    retry: 'Intentar de nuevo',
    offlineSince: 'Sin conexión desde {time}. Posición de las {data}.',
    lookupPlacesError: 'No fue posible cargar la lista de atractivos.',
    lookupNoPlaces: 'Ningún fervedouro tiene fila activa ahora. Revisa la situación de los atractivos o pide ayuda al personal.',
    lookupNoQueueToday: 'sin fila registrada hoy',
    autoRefresh: 'Se actualiza automáticamente cada 20 s',

    notificationInWater: 'Tu grupo ya está en el agua. ¡Que lo disfrutes!',
    notificationNext:
      'Tu grupo es el siguiente — acércate a la entrada.',
    notificationGroupsAheadOne: 'Falta {count} grupo para tu turno.',
    notificationGroupsAheadOther: 'Faltan {count} grupos para tu turno.',

    lookupTitle: 'Tu lugar en la fila',
    lookupSubtitle: 'Ingresa el código impreso en tu ticket de entrada.',
    lookupCodeLabel: 'Código del grupo',
    lookupPlaceLabel: 'Atractivo',
    lookupSelectPlaceholder: 'Seleccionar…',
    lookupInvalidCode: 'Ingresa el código del ticket (ej.: G-042 o 42).',
    lookupChoosePlace: 'Elige el atractivo.',
    lookupNotFound: 'No encontramos ese código para hoy en este atractivo.',
    lookupConnectionError: 'Error de conexión — inténtalo de nuevo.',
    lookupSubmitting: 'Buscando…',
    lookupSubmit: 'Ver mi lugar en la fila',

    regionNow: 'En la región ahora',
    whereNext: '¿A dónde ahora?',
    flowCalm: 'tranquilo',
    flowModerate: 'moderado',
    flowBusy: 'concurrido',
    flowAtLimit: 'en el límite',
    flowUnknown: 'capacidad no registrada',
    situationLivre: 'Libre',
    situationMovimentado: 'Concurrido',
    situationLotado: 'Lleno',
    situationSemRegistro: 'Sin registro reciente',
    situationFechado: 'Cerrado ahora',
    straightLine: 'en línea recta',
    byRoad: 'por carretera — aprox.',
    sandRoadWarn: 'Camino de arena — confirma la ruta con tu guía.',
    stateOpen: 'Abierto',
    stateFull: 'Lleno',
    stateClosed: 'Entrada cerrada',
    statePaused: 'Pausado',
    stateUnknown: 'Sin datos',
    surfaceSand4x4: 'camino de arena',
    surfaceDirt: 'camino de tierra',
    surfaceMixedAsphalt: 'camino parcialmente asfaltado',
    estimateSuffix: '(estimación)',
    guestsOnly: 'solo huéspedes',
    windowEntryUntil: 'entrada hasta {time}',
    windowNightExclusive: 'baño nocturno — solo huéspedes',
    mapHint:
      'El punto azul muestra dónde estás. Toca un marcador para encontrarlo en la lista.',
    metaTitle: 'Jalapão Monitor — Tu lugar en la fila',
    metaDescription:
      'Sigue el lugar de tu grupo en la fila del atractivo y la espera estimada en tiempo real (hora de Brasilia).',
    offerUntil: 'hasta las {time}',
    offerSpots: '{count} cupos informativos',
    viewAttractionPage: 'Ver la página del atractivo',
    eventsOriginalNote: 'Programación publicada por el lugar en portugués.',
    clusterMateirosFervedouros: 'Corredor de los fervedouros de Mateiros',
    clusterMateirosDunas: 'Dunas y Parque Estatal del Jalapão',
    clusterSaoFelix: 'São Félix y los fervedouros del sur',
    clusterLizarda: 'Área protegida Rio Novo y norte de Lizarda',
    clusterPonteAlta: 'Ponte Alta y los cañones',
    clusterNovoAcordo: 'Novo Acordo y regreso por el Rio Sono',
    clusterTaquarucu: 'Taquaruçu y Parque Estatal Serra de Taquaruçu',
    regionFootnote:
      'Los tiempos son para caminos 4x4 desde aquí. Este panel es solo informativo: la entrada a cada atractivo depende de la ocupación al llegar.',
  },
};

/** Interpolação mínima e previsível: `'{count} grupos'`, `{ count: 2 }`. */
export function interpolate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return match;
    return String(values[key]);
  });
}

/** Rótulos do mapa territorial no idioma da página. */
export interface TerritoryMapLabels {
  loadingMap: string;
  /** O arquivo do mapa não chegou (sem sinal). */
  mapNeedsNetwork: string;
  title: string;
  legend: string;
  layers: string;
  layersAria: string;
  base: string;
  baseLight: string;
  baseDark: string;
  baseSatellite: string;
  baseRelief: string;
  overlays: string;
  roadsBySurface: string;
  parkBoundary: string;
  parkBoundaryLegend: string;
  attractions: string;
  hospitalityDining: string;
  roads: string;
  dirt: string;
  sand4x4: string;
  asphalt: string;
  situationSameAsList: string;
  estimateNote: string;
  situation: Record<SituationLevel, string>;
  clusterLabel: string;
  you: string;
  youAreHere: string;
  lodging: string;
  restaurant: string;
  seeCloser: string;
  tapToExplore: string;
  offlineNotice: string;
  tilesUnavailable: string;
  loadingLayer: string;
  layerUnavailable: string;
  zoomIn: string;
  zoomOut: string;
  mapLibrary: string;
  /** Camadas públicas por id de `mapa-fontes.ts`: nome e crédito da fonte. */
  publicSources: Record<PublicSourceId, { label: string; attribution: string }>;
  publicSourceCredit: string;
  publicSourceLoading: string;
  publicSourceFailed: string;
}

/** Fontes de `mapa-fontes.ts` liberadas para o mapa público. */
export type PublicSourceId = 'ibge-malha-municipal' | 'icmbio-uc';

export const TERRITORY_MAP_I18N: Record<FilaLang, TerritoryMapLabels> = {
  pt: {
    loadingMap: 'Carregando mapa do território…',
    mapNeedsNetwork: 'Este mapa precisa de internet para abrir.',
    title: 'Mapa do território',
    legend: 'Legenda',
    layers: 'Camadas',
    layersAria: 'Camadas do mapa',
    base: 'Base',
    baseLight: 'Mapa claro',
    baseDark: 'Mapa escuro',
    baseSatellite: 'Imagem de satélite',
    baseRelief: 'Relevo',
    overlays: 'Sobreposições',
    roadsBySurface: 'Estradas por superfície',
    parkBoundary: 'Divisa do parque',
    parkBoundaryLegend: 'Divisa do Parque Estadual',
    attractions: 'Atrativos',
    hospitalityDining: 'Hospedagem e gastronomia',
    roads: 'Estradas',
    dirt: 'Terra',
    sand4x4: 'Areia (4×4)',
    asphalt: 'Asfalto',
    situationSameAsList: 'Situação (a mesma da lista)',
    estimateNote: 'Estimativa operacional, não uma reserva.',
    situation: {
      livre: 'Livre',
      movimentado: 'Movimentado',
      lotado: 'Lotado',
      sem_registro: 'Sem registro recente',
      fechado: 'Fechado agora',
    },
    clusterLabel: '{count} atrativos neste corredor — aproximar',
    you: 'Você',
    youAreHere: 'Você está aqui — ',
    lodging: 'Hospedagem',
    restaurant: 'Restaurante',
    seeCloser: '{name} — ver de perto',
    tapToExplore: 'Toque para explorar o mapa',
    offlineNotice:
      'Sem conexão. O mapa mostra o que já tinha carregado; a situação pode estar desatualizada.',
    tilesUnavailable:
      'Mapa base indisponível no momento — limites do parque e estradas do território continuam visíveis.',
    loadingLayer: 'Carregando {label}… o mapa continua utilizável.',
    layerUnavailable: '{label} indisponível agora. Voltamos ao mapa claro.',
    zoomIn: 'Aproximar',
    zoomOut: 'Afastar',
    mapLibrary: 'Biblioteca de mapas interativos',
    publicSources: {
      'ibge-malha-municipal': { label: 'Malha municipal (IBGE)', attribution: 'IBGE - Malha Municipal' },
      'icmbio-uc': { label: 'Unidades de Conservação federais (ICMBio)', attribution: 'ICMBio - Limites das UCs Federais' },
    },
    publicSourceCredit: 'Fonte: {sources}',
    publicSourceLoading: 'Carregando camada…',
    publicSourceFailed: 'Não foi possível carregar {label}.',
  },
  en: {
    loadingMap: 'Loading the territory map…',
    mapNeedsNetwork: 'This map needs internet to open.',
    title: 'Territory map',
    legend: 'Legend',
    layers: 'Layers',
    layersAria: 'Map layers',
    base: 'Base',
    baseLight: 'Light map',
    baseDark: 'Dark map',
    baseSatellite: 'Satellite imagery',
    baseRelief: 'Relief',
    overlays: 'Overlays',
    roadsBySurface: 'Roads by surface',
    parkBoundary: 'Park boundary',
    parkBoundaryLegend: 'State Park boundary',
    attractions: 'Attractions',
    hospitalityDining: 'Lodging and dining',
    roads: 'Roads',
    dirt: 'Dirt',
    sand4x4: 'Sand (4×4)',
    asphalt: 'Asphalt',
    situationSameAsList: 'Status (same as the list)',
    estimateNote: 'Operational estimate, not a booking.',
    situation: {
      livre: 'Available',
      movimentado: 'Busy',
      lotado: 'Full',
      sem_registro: 'No recent record',
      fechado: 'Closed now',
    },
    clusterLabel: '{count} attractions along this road — zoom in',
    you: 'You',
    youAreHere: 'You are here — ',
    lodging: 'Lodging',
    restaurant: 'Restaurant',
    seeCloser: '{name} — view up close',
    tapToExplore: 'Tap to explore the map',
    offlineNotice:
      'No connection. The map shows what it had already loaded; the status may be out of date.',
    tilesUnavailable:
      'Base map unavailable right now — park boundaries and territory roads remain visible.',
    loadingLayer: 'Loading {label}… the map remains usable.',
    layerUnavailable: '{label} is unavailable right now. Back to the light map.',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    mapLibrary: 'Interactive map library',
    publicSources: {
      'ibge-malha-municipal': { label: 'Municipal boundaries (IBGE)', attribution: 'IBGE – Municipal boundaries' },
      'icmbio-uc': { label: 'Federal protected areas (ICMBio)', attribution: 'ICMBio – Federal protected area boundaries' },
    },
    publicSourceCredit: 'Source: {sources}',
    publicSourceLoading: 'Loading layer…',
    publicSourceFailed: 'Could not load {label}.',
  },
  es: {
    loadingMap: 'Cargando el mapa del territorio…',
    mapNeedsNetwork: 'Este mapa necesita internet para abrir.',
    title: 'Mapa del territorio',
    legend: 'Leyenda',
    layers: 'Capas',
    layersAria: 'Capas del mapa',
    base: 'Base',
    baseLight: 'Mapa claro',
    baseDark: 'Mapa oscuro',
    baseSatellite: 'Imagen satelital',
    baseRelief: 'Relieve',
    overlays: 'Superposiciones',
    roadsBySurface: 'Caminos por superficie',
    parkBoundary: 'Límite del parque',
    parkBoundaryLegend: 'Límite del Parque Estatal',
    attractions: 'Atractivos',
    hospitalityDining: 'Alojamiento y gastronomía',
    roads: 'Caminos',
    dirt: 'Tierra',
    sand4x4: 'Arena (4×4)',
    asphalt: 'Asfalto',
    situationSameAsList: 'Situación (la misma de la lista)',
    estimateNote: 'Estimación operativa, no una reserva.',
    situation: {
      livre: 'Libre',
      movimentado: 'Concurrido',
      lotado: 'Lleno',
      sem_registro: 'Sin registro reciente',
      fechado: 'Cerrado ahora',
    },
    clusterLabel: '{count} atractivos en este corredor — acercar',
    you: 'Tú',
    youAreHere: 'Estás aquí — ',
    lodging: 'Alojamiento',
    restaurant: 'Restaurante',
    seeCloser: '{name} — ver de cerca',
    tapToExplore: 'Toca para explorar el mapa',
    offlineNotice:
      'Sin conexión. El mapa muestra lo que ya había cargado; la situación puede estar desactualizada.',
    tilesUnavailable:
      'Mapa base no disponible por ahora: los límites del parque y los caminos del territorio siguen visibles.',
    loadingLayer: 'Cargando {label}… el mapa sigue utilizable.',
    layerUnavailable: '{label} no está disponible ahora. Volvimos al mapa claro.',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    mapLibrary: 'Biblioteca de mapas interactivos',
    publicSources: {
      'ibge-malha-municipal': { label: 'Límites municipales (IBGE)', attribution: 'IBGE – Límites municipales' },
      'icmbio-uc': { label: 'Áreas protegidas federales (ICMBio)', attribution: 'ICMBio – Límites de las áreas protegidas federales' },
    },
    publicSourceCredit: 'Fuente: {sources}',
    publicSourceLoading: 'Cargando capa…',
    publicSourceFailed: 'No fue posible cargar {label}.',
  },
};

/** Rótulos do mapa para o idioma da página (PT quando nada é informado). */
export function territoryMapLabels(lang: FilaLang | null | undefined): TerritoryMapLabels {
  return TERRITORY_MAP_I18N[lang ?? 'pt'];
}

/**
 * Distâncias acompanham a convenção do idioma da UI, sem alterar a regra
 * independente de datas/horas, que permanece `pt-BR`.
 */
export function formatFilaDistanceKm(value: number, lang: FilaLang): string {
  const locale = lang === 'pt' ? 'pt-BR' : lang;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

export function queueStatusLabel(t: FilaDictionary, status: string): string {
  switch (status) {
    case 'queued':
      return t.statusQueued;
    case 'visiting':
      return t.statusVisiting;
    case 'exited':
      return t.statusExited;
    case 'unknown':
      return t.statusUnknown;
    default:
      return t.statusUnknown;
  }
}

export function nearbySituationLabel(t: FilaDictionary, level: SituationLevel): string {
  switch (level) {
    case 'livre':
      return t.situationLivre;
    case 'movimentado':
      return t.situationMovimentado;
    case 'lotado':
      return t.situationLotado;
    case 'fechado':
      return t.situationFechado;
    default:
      return t.situationSemRegistro;
  }
}

export function nearbyFlowLabel(t: FilaDictionary, flowBand: string): string {
  switch (flowBand) {
    case 'calm':
      return t.flowCalm;
    case 'moderate':
      return t.flowModerate;
    case 'busy':
      return t.flowBusy;
    case 'at_limit':
      return t.flowAtLimit;
    case 'unknown':
      return t.flowUnknown;
    default:
      return t.flowUnknown;
  }
}

export function nearbyStateLabel(t: FilaDictionary, state: string): string {
  switch (state) {
    case 'open':
      return t.stateOpen;
    case 'full':
      return t.stateFull;
    case 'closed':
      return t.stateClosed;
    case 'paused':
      return t.statePaused;
    case 'unknown':
      return t.stateUnknown;
    default:
      return t.stateUnknown;
  }
}

export function nearbySurfaceLabel(t: FilaDictionary, surface: RoadSurface): string {
  switch (surface) {
    case 'areia_4x4':
      return t.surfaceSand4x4;
    case 'terra_batida':
      return t.surfaceDirt;
    case 'asfalto_misto':
      return t.surfaceMixedAsphalt;
  }
}

/** Rótulo da janela de entrada a partir do horário-limite ("17:30"). */
export function nearbyWindowLabel(
  t: FilaDictionary,
  place: { lastEntry?: string | null; nightExclusive: boolean },
): string | null {
  if (place.nightExclusive) return t.windowNightExclusive;
  return place.lastEntry ? interpolate(t.windowEntryUntil, { time: place.lastEntry }) : null;
}

const CLUSTER_KEY: Record<string, keyof FilaDictionary> = {
  mateiros_fervedouros: 'clusterMateirosFervedouros',
  mateiros_dunas_pej: 'clusterMateirosDunas',
  sao_felix: 'clusterSaoFelix',
  lizarda_norte: 'clusterLizarda',
  ponte_alta: 'clusterPonteAlta',
  novo_acordo_retorno: 'clusterNovoAcordo',
  taquarucu_pre: 'clusterTaquarucu',
};

/** Nome do corredor pelo id; corredor sem tradução não aparece (nunca o id cru). */
export function clusterRegionLabel(t: FilaDictionary, clusterId: string): string | null {
  const key = CLUSTER_KEY[clusterId];
  return key ? t[key] : null;
}

/** Frase compacta de grupos à frente, com plural real em EN/ES. */
export function groupsAheadText(t: FilaDictionary, count: number): string {
  return interpolate(count === 1 ? t.groupsAheadOne : t.groupsAheadOther, {
    count,
  });
}

/** Frase compacta de pessoas à frente, com plural real em EN/ES. */
export function peopleAheadText(t: FilaDictionary, count: number): string {
  return interpolate(count === 1 ? t.peopleAheadOne : t.peopleAheadOther, {
    count,
  });
}

/** Confirmação de movimento da fila com `posição/posições` e equivalentes. */
export function queueMovingText(t: FilaDictionary, count: number): string {
  return interpolate(t.queueMoving, {
    count,
    positionWord: count === 1 ? t.positionSingular : t.positionPlural,
  });
}

/** Corpo da notificação de aproximação, com concordância verbal em EN/ES. */
export function notificationGroupsAheadText(
  t: FilaDictionary,
  count: number,
): string {
  return interpolate(
    count === 1
      ? t.notificationGroupsAheadOne
      : t.notificationGroupsAheadOther,
    { count },
  );
}
