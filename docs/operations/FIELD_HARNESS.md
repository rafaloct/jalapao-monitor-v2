# Harness de campo — tablets físicos, ADB dono único e mock GPS

Como agentes (Muse e subagentes) operam os tablets físicos de teste sem
conflito e sem a lentidão de reconectar ADB a cada sessão. Regras normativas
em [`AGENTS.md`](../../AGENTS.md) § "Tablets físicos, ADB e teste de campo";
este documento é o roteiro operacional.

## Por que reconectar demorava

1. A depuração sem fio do Android 11+ usa **porta aleatória** que muda quando
   a rede oscila ou a depuração é desligada/religada — cada queda exigia novo
   pareamento/código.
2. **Vários agentes** rodando `adb connect`/`adb kill-server` ao mesmo tempo
   derrubavam o daemon e disputavam a chave RSA do aparelho.
3. Forwarders temporários por agente morriam com a sessão e ninguém sabia
   qual rota estava viva.

## Arquitetura: dono único + porta fixa + watchdog + lock

| Peça | Como fica |
|---|---|
| Porta no aparelho | Fixa **5555** (`adb tcpip 5555` uma vez, pelo dono; persiste até reiniciar o aparelho) |
| Endereço | IP fixo do aparelho na tailnet (Tailscale) |
| Dono da conexão | Um único host/daemon. Na VM Muse: `~/workspace/adb-owner/` — forwarder persistente `127.0.0.1:15551..15554 → <IP tailnet>:5555` (a VM só alcança a tailnet via proxy, por isso o forwarder é o dono, não um atalho por agente) |
| Watchdog | Health check a cada 5 s com backoff 5→60 s; **só ele** roda `adb connect/disconnect` |
| Lock | `flock` por aparelho (`adb-owner/locks/<DEV>.lock`): sessão de campo e comando avulso serializam no mesmo arquivo |
| Imagem ao vivo | scrcpy via ADB/tailnet (só vídeo, localhost da VM): frame atual + árvore de acessibilidade antes de cada toque |

Aparelhos do setup 3+1:

| Letra | Aparelho | Papel | Serial local (VM) |
|---|---|---|---|
| A | Galaxy Tab S4 | posto1 | `127.0.0.1:15551` |
| B | Redmi Pad 2 | posto2 | `127.0.0.1:15552` |
| D | Redmi Note 12 Pro | turista | `127.0.0.1:15553` |
| C | Redmi Pad 2 | posto3 | `127.0.0.1:15554` |

Subir o dono (idempotente; não persiste reboot da VM):

```bash
~/workspace/adb-owner/start.sh
```

Aparelho novo ou que nunca escutou 5555: conectar uma única vez (USB ou
depuração sem fio com código), o **dono** roda `adb -s <serial> tcpip 5555`,
e o watchdog assume daí em diante. Agente nunca roda
`kill-server/connect/disconnect/tcpip/pair`.

Se os agentes rodarem em outro nó da tailnet, o dono expõe o servidor ADB
só na interface Tailscale (`adb -a -P 5037 nodaemon server`) e os agentes
usam `ADB_SERVER_SOCKET=tcp:<IP_TAILSCALE_DO_HOST>:5037`. Nunca expor ADB
nem stream de tela fora de localhost/tailnet.

## Wrapper de campo

Toda sessão em tablet real passa pelo wrapper (lock de sessão, evidência
antes/depois, restauração de rede):

```bash
# Mock GPS (Mateiros/Jalapão) no tablet B
bash scripts/run_field_test.sh --device B --lat -10.5469 --lon -46.4211 --acc 3.5

# Coleta offline no A + teste de integração no aparelho real
bash scripts/run_field_test.sh --device A --offline \
    --test integration_test/campo_test.dart

# Limpar o mock GPS
bash scripts/run_field_test.sh --device B --clear-gps

# Ver os comandos sem tocar o aparelho
bash scripts/run_field_test.sh --dry-run --device C --lat -10.5 --lon -46.4
```

- `--offline` corta wifi/dados e **restaura no fim mesmo em falha** (trap).
- Screenshot + árvore (`uiautomator dump`) antes/depois em
  `artifacts/field/` (fora do git; não publicar imagem de campo).
- Pacote que não termine em `.staging` é recusado.
- Testes do wrapper sem hardware: `bash scripts/test_run_field_test.sh`.

Rota simulada (transecto): repetir o broadcast/wrapper com coordenadas em
sequência, um ponto por vez, verificando a tela entre pontos — o lock de
sessão mantém a ordem; não disparar pontos em paralelo no mesmo aparelho.

## Mock GPS nos tablets físicos (sem app de Fake GPS)

`adb emu geo` só existe em emulador. Nos tablets físicos, o flavor
**staging** traz `MockLocationReceiver`
(`android/app/src/staging/kotlin/.../MockLocationReceiver.kt`), que injeta
a coordenada via `LocationManager.addTestProvider`/`setTestProviderLocation`
nos providers gps/network/fused. O Dart (`geolocator`) lê como GPS real,
sem mudar lógica de negócio. **Produção e e2e não contêm a classe nem o
receiver** — é source set do flavor staging, com trava extra de pacote
`.staging` no próprio receiver.

Pré-condição (uma vez por aparelho): autorizar o staging como app de
localização fictícia — Opções do desenvolvedor > Selecionar app de local
fictício, ou o wrapper faz `appops set <pacote> android:mock_location allow`.

Manual, sem wrapper (broadcast **explícito**; implícito não acorda receiver
de manifesto desde o Android 8):

```bash
PKG=br.gov.to.jalapao.jalapao_monitor.staging
adb -s 127.0.0.1:15552 shell appops set $PKG android:mock_location allow
adb -s 127.0.0.1:15552 shell am broadcast \
    -n $PKG/.MockLocationReceiver \
    -a br.gov.to.jalapao.jalapao_monitor.SIMULAR_GPS_CAMPO \
    --ed lat -10.5469 --ed lon -46.4211 --ef acc 3.5
# limpar:
adb -s 127.0.0.1:15552 shell am broadcast \
    -n $PKG/.MockLocationReceiver \
    -a br.gov.to.jalapao.jalapao_monitor.SIMULAR_GPS_CAMPO --ez clear true
```

Extras aceitos: `lat`/`lon` (double, obrigatórios juntos), `acc` (float,
padrão 5), `alt` (double), `speed`/`bearing` (float), `clear` (boolean).
Coordenada fora de faixa é ignorada e registrada em log
(`adb logcat -s MockLocationReceiver`).

Segurança: o receiver é exportado **só no staging**, para dados sintéticos
de teste. Qualquer app local poderia enviar coordenada ao staging — por
isso staging nunca carrega conta/dados reais, e produção não tem o código.

Nota: tablets Android 12+ também aceitam `cmd location providers
set-test-provider-location`, mas o Galaxy Tab S4 (Android 10) não tem esse
comando; o receiver é a rota uniforme nos três tablets.

## Operação sem conflito (resumo)

1. Um agente dono por aparelho durante o roteiro inteiro.
2. Observar frame + árvore → tocar por rótulo (centro dos bounds) →
   re-observar e confirmar. Nunca coordenada chutada.
3. Evidência por passo (screenshot antes/depois, versão, registro no
   servidor). Reportar evidência, não atividade.
4. Aparelhos diferentes em paralelo; mesmo aparelho, fila pelo lock.
5. Carregar B/C/D antes do roteiro; registrar bateria/versão no início.
