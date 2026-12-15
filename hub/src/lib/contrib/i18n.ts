/** Textos das contribuições públicas (pt/en/es), no padrão de atrativos-i18n. */
import type { AtrativosLang } from '../atrativos-i18n';

export interface ContribDictionary {
  galleryTitle: string;
  galleryEmpty: string;
  sourcePosto: string;
  sourceColaborador: string;
  sourceVisitante: string;
  today: string;
  yesterday: string;
  sendCta: string;
  sendNote: string;
  report: string;
  reported: string;
  formTitle: string;
  choosePhoto: string;
  changePhoto: string;
  useLocation: string;
  locating: string;
  locationOk: string;
  locationNone: string;
  facesNote: string;
  captionLabel: string;
  consent: string;
  send: string;
  sending: string;
  close: string;
  privacyNote: string;
  doneTitle: string;
  doneBody: string;
  queuedTitle: string;
  queuedBody: string;
  retry: string;
  rejectedTitle: string;
  chooseOther: string;
  outbox: string;
  codes: Record<string, string>;
}

const pt: ContribDictionary = {
  galleryTitle: 'Fotos recentes',
  galleryEmpty: 'Ainda não há fotos recentes. Está aqui? Envie a primeira.',
  sourcePosto: 'Equipe do local',
  sourceColaborador: 'Guia colaborador',
  sourceVisitante: 'Visitante',
  today: 'Hoje',
  yesterday: 'Ontem',
  sendCta: 'Enviar uma foto de hoje',
  sendNote: 'Sem login. As fotos passam por filtros automáticos e por revisão antes de aparecer. Rostos são desfocados.',
  report: 'Denunciar',
  reported: 'Obrigado. Vamos revisar.',
  formTitle: 'Enviar foto',
  choosePhoto: 'Tirar ou escolher foto',
  changePhoto: 'Trocar foto',
  useLocation: 'Confirmar que estou no local',
  locating: 'Buscando localização…',
  locationOk: 'Localização confirmada (só a distância até o atrativo é guardada).',
  locationNone: 'Sem localização, a foto passa por revisão mais cuidadosa.',
  facesNote: 'Rostos são desfocados automaticamente antes da revisão.',
  captionLabel: 'Legenda (opcional, até 140 caracteres)',
  consent:
    'A foto é minha, foi tirada hoje neste lugar e autorizo o uso com licença CC BY 4.0 (pode ser reutilizada citando o projeto). Não há pessoas em primeiro plano nem crianças identificáveis.',
  send: 'Enviar foto',
  sending: 'Enviando…',
  close: 'Fechar',
  privacyNote: 'Não pedimos nome nem e-mail. A sua localização não é publicada nem guardada.',
  doneTitle: 'Foto recebida!',
  doneBody: 'Ela aparece nesta página depois da revisão, normalmente no mesmo dia. Obrigado por ajudar quem vem depois.',
  queuedTitle: 'Sem sinal agora',
  queuedBody: 'A foto ficou guardada neste aparelho e será enviada sozinha quando a internet voltar (até 7 dias).',
  retry: 'Tentar enviar agora',
  rejectedTitle: 'Não foi possível aceitar',
  chooseOther: 'Escolher outra foto',
  outbox: 'foto(s) aguardando sinal para enviar',
  codes: {
    impropria: 'A foto parece ter conteúdo impróprio.',
    print_texto: 'A imagem parece um print de tela ou tem muito texto.',
    repetida: 'Essa foto já foi enviada antes.',
    antiga: 'A foto é antiga. Envie uma tirada hoje.',
    fora_do_local: 'Você parece estar a mais de 1 km deste atrativo.',
    baixa_qualidade: 'A imagem é pequena demais ou não pôde ser lida.',
    limite_local: 'Limite de 5 fotos por dia neste atrativo.',
    limite_dia: 'Limite de fotos por dia atingido.',
    limite_ip: 'Muitos envios desta rede hoje. Tente amanhã.',
    legenda: 'A legenda não pode ter links, telefones ou palavrões.',
    turnstile: 'A verificação anti-robô falhou. Tente de novo.',
    arquivo_grande: 'Arquivo grande demais.',
    desligado: 'O envio de fotos está desligado no momento.',
    outra: 'Não foi possível aceitar esta foto.',
  },
};

const en: ContribDictionary = {
  galleryTitle: 'Recent photos',
  galleryEmpty: 'No recent photos yet. Are you here? Send the first one.',
  sourcePosto: 'Site staff',
  sourceColaborador: 'Volunteer guide',
  sourceVisitante: 'Visitor',
  today: 'Today',
  yesterday: 'Yesterday',
  sendCta: "Send a photo from today",
  sendNote: 'No login. Photos go through automatic filters and human review before showing up. Faces are blurred.',
  report: 'Report',
  reported: 'Thanks. We will review it.',
  formTitle: 'Send photo',
  choosePhoto: 'Take or choose a photo',
  changePhoto: 'Change photo',
  useLocation: "Confirm I'm here",
  locating: 'Getting location…',
  locationOk: 'Location confirmed (only the distance to the attraction is kept).',
  locationNone: 'Without location, the photo gets a stricter review.',
  facesNote: 'Faces are blurred automatically before review.',
  captionLabel: 'Caption (optional, up to 140 characters)',
  consent:
    'The photo is mine, was taken here today and I license it under CC BY 4.0 (reusable with credit to the project). No people in the foreground or identifiable children.',
  send: 'Send photo',
  sending: 'Sending…',
  close: 'Close',
  privacyNote: 'We do not ask for your name or e-mail. Your location is neither published nor stored.',
  doneTitle: 'Photo received!',
  doneBody: 'It shows up on this page after review, usually the same day. Thanks for helping the next visitors.',
  queuedTitle: 'No signal right now',
  queuedBody: 'The photo was saved on this device and will be sent automatically when the internet is back (up to 7 days).',
  retry: 'Try sending now',
  rejectedTitle: 'We could not accept it',
  chooseOther: 'Choose another photo',
  outbox: 'photo(s) waiting for signal',
  codes: {
    impropria: 'The photo seems to have inappropriate content.',
    print_texto: 'The image looks like a screenshot or has too much text.',
    repetida: 'This photo was already sent.',
    antiga: 'The photo is old. Send one taken today.',
    fora_do_local: 'You seem to be more than 1 km away from this attraction.',
    baixa_qualidade: 'The image is too small or could not be read.',
    limite_local: 'Limit of 5 photos per day for this attraction.',
    limite_dia: 'Daily photo limit reached.',
    limite_ip: 'Too many uploads from this network today. Try tomorrow.',
    legenda: 'The caption cannot contain links, phone numbers or swear words.',
    turnstile: 'The anti-robot check failed. Try again.',
    arquivo_grande: 'File too large.',
    desligado: 'Photo uploads are turned off right now.',
    outra: 'We could not accept this photo.',
  },
};

const es: ContribDictionary = {
  galleryTitle: 'Fotos recientes',
  galleryEmpty: 'Aún no hay fotos recientes. ¿Estás aquí? Envía la primera.',
  sourcePosto: 'Equipo del lugar',
  sourceColaborador: 'Guía colaborador',
  sourceVisitante: 'Visitante',
  today: 'Hoy',
  yesterday: 'Ayer',
  sendCta: 'Enviar una foto de hoy',
  sendNote: 'Sin registro. Las fotos pasan por filtros automáticos y revisión antes de aparecer. Las caras se difuminan.',
  report: 'Denunciar',
  reported: 'Gracias. La revisaremos.',
  formTitle: 'Enviar foto',
  choosePhoto: 'Tomar o elegir foto',
  changePhoto: 'Cambiar foto',
  useLocation: 'Confirmar que estoy aquí',
  locating: 'Buscando ubicación…',
  locationOk: 'Ubicación confirmada (solo se guarda la distancia al atractivo).',
  locationNone: 'Sin ubicación, la foto tendrá una revisión más estricta.',
  facesNote: 'Las caras se difuminan automáticamente antes de la revisión.',
  captionLabel: 'Leyenda (opcional, hasta 140 caracteres)',
  consent:
    'La foto es mía, fue tomada hoy en este lugar y autorizo su uso con licencia CC BY 4.0 (reutilizable citando el proyecto). No hay personas en primer plano ni niños identificables.',
  send: 'Enviar foto',
  sending: 'Enviando…',
  close: 'Cerrar',
  privacyNote: 'No pedimos nombre ni correo. Tu ubicación no se publica ni se guarda.',
  doneTitle: '¡Foto recibida!',
  doneBody: 'Aparece en esta página después de la revisión, normalmente el mismo día. Gracias por ayudar a los próximos visitantes.',
  queuedTitle: 'Sin señal ahora',
  queuedBody: 'La foto quedó guardada en este dispositivo y se enviará sola cuando vuelva internet (hasta 7 días).',
  retry: 'Intentar enviar ahora',
  rejectedTitle: 'No se pudo aceptar',
  chooseOther: 'Elegir otra foto',
  outbox: 'foto(s) esperando señal',
  codes: {
    impropria: 'La foto parece tener contenido inapropiado.',
    print_texto: 'La imagen parece una captura de pantalla o tiene mucho texto.',
    repetida: 'Esta foto ya fue enviada.',
    antiga: 'La foto es antigua. Envía una tomada hoy.',
    fora_do_local: 'Parece que estás a más de 1 km de este atractivo.',
    baixa_qualidade: 'La imagen es demasiado pequeña o no se pudo leer.',
    limite_local: 'Límite de 5 fotos por día en este atractivo.',
    limite_dia: 'Límite diario de fotos alcanzado.',
    limite_ip: 'Demasiados envíos desde esta red hoy. Intenta mañana.',
    legenda: 'La leyenda no puede tener enlaces, teléfonos ni groserías.',
    turnstile: 'La verificación anti-robot falló. Intenta de nuevo.',
    arquivo_grande: 'Archivo demasiado grande.',
    desligado: 'El envío de fotos está desactivado ahora.',
    outra: 'No se pudo aceptar esta foto.',
  },
};

export const CONTRIB_I18N: Record<AtrativosLang, ContribDictionary> = { pt, en, es };

export function contribCodeMessage(t: ContribDictionary, code: string | null | undefined): string {
  return (code && t.codes[code]) || t.codes.outra;
}
