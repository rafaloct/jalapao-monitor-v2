/** Textos de `/baixar` (só servidor). Marcação de `components/Rich.tsx`. */
import type { AtrativosLang } from './atrativos-i18n';

// "Sync OK", "pend.", "Offline", "VINCULAR" e "Instalar" são os rótulos que
// aparecem no aparelho, em português: nas traduções vão entre aspas, com o
// significado ao lado.
const pt = {
  metaTitle: 'Baixar o app do posto — Jalapão Monitor',
  metaDescription:
    'App Android para quem trabalha em atrativo, pousada ou restaurante: roteiro de instalação, atualização e vinculação da conta do posto.',
  title: 'App do posto de campo',
  lead:
    'Para quem trabalha num atrativo, pousada ou restaurante do Jalapão e para a coordenação ou gestor do atrativo que instala e atualiza os tablets.',
  download: 'Download',
  downloadCta: 'Baixar o app (Android)',
  version: 'Versão {version}',
  published: 'publicada em {date}',
  checkTitle: 'Conferir se o arquivo chegou inteiro',
  checkBody: 'Opcional, no computador: a soma do arquivo baixado precisa ser igual a esta. Se for diferente, apague e baixe de novo.',
  checkHow: 'No Windows: `certutil -hashfile jalapao-monitor.apk SHA256`. No Linux: `sha256sum jalapao-monitor.apk`.',
  notes: 'O que esta versão tem (GitHub)',
  noApk:
    'O arquivo oficial do app é entregue pela coordenação do projeto. Os tablets da frota recebem a atualização pelo Headwind MDM (com um toque em Instalar na tela); para um aparelho novo, fale com a coordenação.',
  guideTitle: 'Roteiro de instalação e atualização',
  guideLead:
    'Para a coordenação ou gestor do atrativo, sempre **num horário sem fila** (fora do turno, com sinal estável e bateria carregada).',
  step1: '1. Confira 0 pendências antes de instalar',
  step1Items: [
    '**A partir da versão 2.4.0:** abra a [aba Tablets do /painel](/painel#aba-tablets) e confirme que o tablet tem **0 pendências** e último aviso recente.',
    '**Sem acesso à aba Tablets:** confira o selo no topo do app no próprio tablet. Só instale ou atualize com o selo em **“Sync OK”**. Se mostrar pendências, conecte à internet, toque no selo para enviar e espere zerar.',
    'Se houver pendências que não sobem, **pare e avise a coordenação**.',
  ],
  step2: '2. Instale ou atualize por um dos dois caminhos',
  mdmTitle: 'Pelo Headwind MDM (sem cabo)',
  mdmBody:
    'A coordenação libera a versão nova na configuração do tablet no MDM. Quando o aviso aparecer no aparelho, toque em **Instalar** (os tablets não são _device owner_, então pedem esse toque). Se o Play Protect pedir verificação, toque em **Mais detalhes** → **Instalar sem análise**.',
  usbTitle: 'Pelo cabo USB (adb)',
  usbBody:
    'Com o APK oficial da release assinada, rode `adb install -r jalapao-monitor.apk` para atualizar por cima. **Nunca desinstale o app nem limpe os dados** — isso apaga registros locais e exige reconfigurar o tablet.',
  step3: '3. Voltar de versão não funciona',
  step3Body:
    'O Android não instala uma versão mais antiga por cima de uma mais nova, e desinstalar apaga dados do aparelho. Se uma versão apresentar problema, a saída é publicar e instalar uma **versão mais nova** com a correção.',
  step4: '4. Vincule a conta posto-NN e confira no painel',
  step4Body:
    'A configuração inicial pede apenas o ID do tablet e o local — ela não vincula a conta de posto sozinha. Na tela de escolha do local, toque no crachá **“Conta do posto”**, entre com a conta **posto-NN** entregue pela coordenação e toque em **VINCULAR**. O tablet guarda o acesso com segurança e renova sozinho; quem opera o turno não precisa saber a senha (nunca compartilhe senhas em chat ou papel). Em seguida, confirme na [aba Tablets do /painel](/painel#aba-tablets) que o tablet voltou listado com a conta **posto-NN** vinculada, **0 pendências** e situação **Em dia**.',
  dailyTitle: 'Uso no turno',
  daily: [
    {
      title: 'Escolha o seu posto',
      body: 'Na primeira abertura o app lista os locais ativos. Toque no local onde você está hoje. Fervedouro abre a fila (fila → água → concluído); cachoeira e outros atrativos abrem o contador; pousada, restaurante, fazenda e chácaras abrem as reservas.',
    },
    {
      title: 'Trabalhe mesmo sem sinal',
      body: 'Tudo fica guardado no tablet e sobe sozinho quando a internet volta. O aviso no topo da tela mostra "Sync OK" quando está tudo enviado, um número com "pend." (por exemplo "3 pend.") quando ainda há registros esperando sinal e "Offline" quando não há internet. Tocar no aviso tenta enviar na hora.',
    },
    {
      title: 'Funções do gestor',
      body: 'O escudo no topo abre o Painel do Gestor (com login): ligar cobrança, catálogo, diárias e fechamento do dia. O operador do dia não precisa de login para registrar grupos.',
    },
  ],
  oneTablet: 'Um tablet por posto: dois aparelhos registrando o mesmo local podem duplicar grupos.',
};

export type BaixarDictionary = typeof pt;

const en: BaixarDictionary = {
  metaTitle: 'Download the field app — Jalapão Monitor',
  metaDescription:
    'Android app for people who work at an attraction, guesthouse or restaurant: how to install, update and link the post’s account.',
  title: 'Field app',
  lead:
    'For people who work at an attraction, guesthouse or restaurant in Jalapão, and for the coordinators or managers who install and update the tablets. The app itself is in Portuguese.',
  download: 'Download the file',
  downloadCta: 'Download the app (Android)',
  version: 'Version {version}',
  published: 'released on {date}',
  checkTitle: 'Check that the file arrived complete',
  checkBody: 'Optional, on a computer: the checksum of the downloaded file must match this one. If it does not, delete the file and download it again.',
  checkHow: 'On Windows: `certutil -hashfile jalapao-monitor.apk SHA256`. On Linux: `sha256sum jalapao-monitor.apk`.',
  notes: 'What is in this version (GitHub, in Portuguese)',
  noApk:
    'The official app file is handed over by the project coordinators. Tablets in the fleet receive updates through Headwind MDM (with one tap on “Instalar” — install — on the screen); for a new device, talk to the coordinators.',
  guideTitle: 'Installation and update guide',
  guideLead:
    'For coordinators or attraction managers, always **at a time with no line** (off shift, with stable signal and a charged battery).',
  step1: '1. Check for 0 pending records before installing',
  step1Items: [
    '**From version 2.4.0 on:** open the [Tablets tab in /painel](/painel#aba-tablets) and confirm that the tablet has **0 pending records** and a recent last report.',
    '**Without access to the Tablets tab:** check the badge at the top of the app on the tablet itself. Only install or update when the badge says **“Sync OK”**. If it shows pending records, connect to the internet, tap the badge to send them and wait for zero.',
    'If there are pending records that will not upload, **stop and tell the coordinators**.',
  ],
  step2: '2. Install or update in one of two ways',
  mdmTitle: 'Through Headwind MDM (no cable)',
  mdmBody:
    'The coordinators release the new version in the tablet’s MDM configuration. When the notice appears on the device, tap **“Instalar”** (install); the tablets are not _device owner_, so they ask for this tap. If Play Protect asks to scan the app, tap **“Mais detalhes”** (more details) → **“Instalar sem análise”** (install without scanning).',
  usbTitle: 'Through a USB cable (adb)',
  usbBody:
    'With the official APK from the signed release, run `adb install -r jalapao-monitor.apk` to update over the current version. **Never uninstall the app or clear its data** — that deletes local records and means setting up the tablet again.',
  step3: '3. Going back a version does not work',
  step3Body:
    'Android does not install an older version over a newer one, and uninstalling deletes data from the device. If a version has a problem, the way out is to publish and install a **newer version** with the fix.',
  step4: '4. Link the posto-NN account and check the dashboard',
  step4Body:
    'The initial setup only asks for the tablet ID and the place — it does not link the post’s account by itself. On the screen where you choose the place, tap the **“Conta do posto”** (post account) badge, sign in with the **posto-NN** account provided by the coordinators and tap **“VINCULAR”** (link). The tablet stores the access securely and renews it on its own; shift staff do not need to know the password (never share passwords in chat or on paper). Then confirm in the [Tablets tab in /painel](/painel#aba-tablets) that the tablet is listed again with the **posto-NN** account linked, **0 pending records** and the status **“Em dia”** (up to date).',
  dailyTitle: 'Using it on shift',
  daily: [
    {
      title: 'Choose your post',
      body: 'The first time you open the app, it lists the active places. Tap the place where you are today. Fervedouros (spring pools) open the line (waiting → in the water → done); waterfalls and other attractions open the counter; guesthouses, restaurants, farms and country houses open the bookings.',
    },
    {
      title: 'Work even without signal',
      body: 'Everything is stored on the tablet and uploads by itself when the internet is back. The notice at the top of the screen shows “Sync OK” when everything has been sent, a number with “pend.” (for example “3 pend.”) when there are still records waiting for signal, and “Offline” when there is no internet. Tap the notice to try sending right away.',
    },
    {
      title: 'Manager functions',
      body: 'The shield at the top opens the manager’s panel (with a login): turn on charging, catalogue, room rates and end-of-day closing. The day’s operator does not need a login to record groups.',
    },
  ],
  oneTablet: 'One tablet per post: two devices recording the same place may duplicate groups.',
};

const es: BaixarDictionary = {
  metaTitle: 'Descargar la app del puesto — Jalapão Monitor',
  metaDescription:
    'App Android para quienes trabajan en un atractivo, posada o restaurante: cómo instalarla, actualizarla y vincular la cuenta del puesto.',
  title: 'App del puesto de campo',
  lead:
    'Para quienes trabajan en un atractivo, posada o restaurante del Jalapão y para la coordinación o el gestor del atractivo que instala y actualiza las tabletas. La app está en portugués.',
  download: 'Descarga',
  downloadCta: 'Descargar la app (Android)',
  version: 'Versión {version}',
  published: 'publicada el {date}',
  checkTitle: 'Comprobar que el archivo llegó completo',
  checkBody: 'Opcional, en la computadora: la suma del archivo descargado debe ser igual a esta. Si es diferente, bórralo y descárgalo de nuevo.',
  checkHow: 'En Windows: `certutil -hashfile jalapao-monitor.apk SHA256`. En Linux: `sha256sum jalapao-monitor.apk`.',
  notes: 'Qué trae esta versión (GitHub, en portugués)',
  noApk:
    'El archivo oficial de la app lo entrega la coordinación del proyecto. Las tabletas de la flota reciben la actualización por Headwind MDM (con un toque en “Instalar” en la pantalla); para un dispositivo nuevo, habla con la coordinación.',
  guideTitle: 'Guía de instalación y actualización',
  guideLead:
    'Para la coordinación o el gestor del atractivo, siempre **en un horario sin fila** (fuera del turno, con señal estable y batería cargada).',
  step1: '1. Comprueba que haya 0 pendientes antes de instalar',
  step1Items: [
    '**A partir de la versión 2.4.0:** abre la [pestaña Tablets de /painel](/painel#aba-tablets) y confirma que la tableta tiene **0 pendientes** y un último aviso reciente.',
    '**Sin acceso a la pestaña Tablets:** revisa el sello en la parte superior de la app, en la propia tableta. Instala o actualiza solo con el sello en **“Sync OK”**. Si muestra pendientes, conéctate a internet, toca el sello para enviar y espera a que llegue a cero.',
    'Si hay pendientes que no se envían, **detente y avisa a la coordinación**.',
  ],
  step2: '2. Instala o actualiza por uno de los dos caminos',
  mdmTitle: 'Por Headwind MDM (sin cable)',
  mdmBody:
    'La coordinación libera la versión nueva en la configuración de la tableta en el MDM. Cuando aparezca el aviso en el dispositivo, toca **“Instalar”** (las tabletas no son _device owner_, por eso piden ese toque). Si Play Protect pide verificar la app, toca **“Mais detalhes”** (más detalles) → **“Instalar sem análise”** (instalar sin análisis).',
  usbTitle: 'Por cable USB (adb)',
  usbBody:
    'Con el APK oficial de la versión firmada, ejecuta `adb install -r jalapao-monitor.apk` para actualizar encima. **Nunca desinstales la app ni borres los datos**: eso elimina registros locales y obliga a configurar la tableta de nuevo.',
  step3: '3. Volver a una versión anterior no funciona',
  step3Body:
    'Android no instala una versión más antigua encima de una más nueva, y desinstalar borra datos del dispositivo. Si una versión tiene un problema, la salida es publicar e instalar una **versión más nueva** con la corrección.',
  step4: '4. Vincula la cuenta posto-NN y revisa el panel',
  step4Body:
    'La configuración inicial solo pide el ID de la tableta y el lugar: no vincula la cuenta del puesto por sí sola. En la pantalla donde se elige el lugar, toca la credencial **“Conta do posto”** (cuenta del puesto), entra con la cuenta **posto-NN** entregada por la coordinación y toca **“VINCULAR”**. La tableta guarda el acceso de forma segura y lo renueva sola; quien opera el turno no necesita saber la contraseña (nunca compartas contraseñas por chat o en papel). Después, confirma en la [pestaña Tablets de /painel](/painel#aba-tablets) que la tableta aparece de nuevo con la cuenta **posto-NN** vinculada, **0 pendientes** y situación **“Em dia”** (al día).',
  dailyTitle: 'Uso en el turno',
  daily: [
    {
      title: 'Elige tu puesto',
      body: 'La primera vez que se abre, la app muestra los lugares activos. Toca el lugar donde estás hoy. Los fervedouros abren la fila (fila → agua → completado); las cascadas y otros atractivos abren el contador; las posadas, restaurantes, haciendas y casas de campo abren las reservas.',
    },
    {
      title: 'Trabaja incluso sin señal',
      body: 'Todo queda guardado en la tableta y se envía solo cuando vuelve internet. El aviso en la parte superior muestra “Sync OK” cuando todo está enviado, un número con “pend.” (por ejemplo, “3 pend.”) cuando aún hay registros esperando señal y “Offline” cuando no hay internet. Tocar el aviso intenta enviar en el momento.',
    },
    {
      title: 'Funciones del gestor',
      body: 'El escudo en la parte superior abre el panel del gestor (con inicio de sesión): activar cobros, catálogo, tarifas diarias y cierre del día. El operador del día no necesita iniciar sesión para registrar grupos.',
    },
  ],
  oneTablet: 'Una tableta por puesto: dos dispositivos que registran el mismo lugar pueden duplicar grupos.',
};

export const BAIXAR_I18N: Record<AtrativosLang, BaixarDictionary> = { pt, en, es };
