# Spec — interface `PrinterAdapter` (LAN/USB/Bluetooth)

- **Status:** `PROPOSED` — recorte do epic
  [#6](https://github.com/rafaloct/jalapao-monitor-v2/issues/6) (tarefa 6.3 da
  [decomposição](../proposals/EPIC_DECOMPOSITION.md)). Aguarda revisão na
  [#87](https://github.com/rafaloct/jalapao-monitor-v2/issues/87).
- **Escopo:** o **contrato da interface do adapter de impressão térmica** no
  tablet — transportes LAN/USB/Bluetooth, capacidades declaráveis, ciclo de
  conexão, taxonomia de erros e mapeamento para UX. **Desacoplada do
  domínio**: o adapter recebe documento já renderizado e não conhece recibo,
  senha ou pagamento. Nenhum driver, SDK de fabricante ou I/O real —
  especificação + stub de tipos.
- **Depende de:** `print_job` e `error_kind` de
  [`payment-print-events.md`](./payment-print-events.md) §3/§4.2 (#86),
  não-credenciamento e mediação de `thermal_printer` em
  [`device-lifecycle.md`](./device-lifecycle.md) §2 (#106), mitigações de
  [`../security/THREAT_MODEL.md`](../security/THREAT_MODEL.md) §3.4 (#105),
  vivacidade mediada em [`device-heartbeat.md`](./device-heartbeat.md)
  §3.1.1/§6 (#109) e documento emitível de [`receipt.md`](./receipt.md) (#85).
> **Nota de estado (2026-12-19):** esta spec segue `PROPOSED` — o texto
> abaixo é o contrato proposto, não uma declaração de aprovação. Separado
> disso, existe implementação no app (`EscPosPrinterAdapter`,
> `FakePrinterAdapter`/`NoPrinterAdapter`, `PrinterManager`,
> `PrintQueueService`, `EscPosRenderer`) que segue esta interface,
> incluindo replay do status corrente na assinatura (§8) e a fila local
> bounded de 8 jobs (§9-D5, inalterada). Implementação provada por testes
> unitários/fake **não** é validação em impressora real — nenhum hardware
> térmico foi exercido nesta frente.
>
- **Stub:** [`lib/services/printer/printer_adapter.dart`](../../lib/services/printer/printer_adapter.dart)
  — contrato de tipos Dart puro; validado por `flutter analyze` (§10).

## 1. Posição na arquitetura

```
domínio (receipt/queue/payment)   ←→   servidor (print_job: fonte de verdade)
        │ renderiza                                   ▲ resultado terminal
        ▼                                             │ print.complete/fail
  PrinterAdapter ── transporte (LAN/USB/BT) ──► impressora térmica
```

- A impressora **nunca é cliente da API** (`device-lifecycle.md` §2): não tem
  credencial e não emite comandos. Aparece nos eventos como `printer_ref`
  (`prn_*`) — vínculo lógico declarado pelo tablet mediador.
- O adapter é **saída unidirecional** (THREAT_MODEL §3.4-E): recebe documento
  de transação já validada e devolve resultado; não lê nem escreve backend,
  e seu canal com o periférico não vira vetor de escrita no tablet.
- O `print_job` do servidor continua sendo a **unidade de resultado**
  (`payment-print-events.md` §3): o adapter executa tentativas internas, mas
  reporta ao domínio **um** resultado terminal por job — que vira
  `print.complete` ou `print.fail`.

## 2. Modelo de entrega — `PrintDocument`

O adapter é agnóstico de `document_kind`. A camada documental renderiza um
payload físico e o entrega:

| Elemento | Conteúdo | Regra |
|---|---|---|
| `jobRef` | `print_ref` (`prj_*`) do job de origem | Correlação com o `print_job` do servidor — o adapter não gera identidade |
| `payload` | Bytes do documento já renderizados no perfil do dispositivo | Layout (tipografia, legenda "SEM VALOR FISCAL", largura 58/80 mm) é responsabilidade da camada documental — fora do adapter |
| `qrPayload` | String opaca do QR de conferência (ex.: `JMV2-RCP1:<verify_code>`, `receipt.md` §5) | Opcional; ausente em perfis sem suporte a QR (`supportsQr=false`) — fallback é o `verify_code` impresso como texto |
| `cut` | Corte de papel ao final | Honrado apenas quando `hasCutter=true` |

O **mesmo canal** atende os dois documentos emitíveis de `receipt.md` §2:

- `queue_ticket` — **senha/grupo de fila sem venda** (aceite da #87):
  `ticket_label` + `pax_qty` + QR de conferência, sem bloco de pagamento.
  É o documento mínimo: só exige `payload` + `jobRef`.
- `receipt` — recibo de consumo com pagamento confirmado: mesmo envelope,
  payload mais rico (bloco `payment` renderizado).

`voucher` permanece não emitível (GAP de #5, `payment-print-events.md` D4) —
quando ganhar ciclo de vida, entra pelo mesmo modelo sem mudança de
interface.

## 3. Transportes e capacidades

`PrinterTransport` fixa os três canais do aceite; `PrinterCapabilities`
declara o que o par transporte+dispositivo realmente oferece — a UX nunca
presume capacidade não declarada.

| Transporte | Endereço (`PrinterEndpoint`) | Descoberta | Leitura de status | Falhas típicas | Perfil de uso |
|---|---|---|---|---|---|
| `lan` | `host` + `port` (perfil ESC/POS de referência: TCP 9100) | Configuração manual; mDNS opcional | Comum (comandos de status do perfil) | Rede do atrativo fora, IP alterado por DHCP, isolamento de VLAN | Base fixa do atrativo; recomendado IP reservado/estático |
| `usb` | `devicePath` (identificador do dispositivo acoplado/OTG) | Enumeração de dispositivos do SO | Depende do perfil do dispositivo | Cabo/OTG solto, permissão USB do Android revogada | Bancada/dock junto ao tablet |
| `bluetooth` | `macAddress` do pareamento | Pareamento/descoberta do SO | Comum em SPP; limitado em BLE GATT | Pareamento perdido, alcance/interferência, reconexão lenta | Impressora móvel próxima ao monitor |

| Capacidade | Significado | Efeito quando `false` |
|---|---|---|
| `canDiscover` | Transporte enumera periféricos | Endpoint só por configuração manual |
| `canQueryStatus` | `queryStatus()` devolve dado real | `queryStatus` → `health=unknown`; UX não mostra "sem papel" antecipado — falhas físicas só aparecem no job (§5, regra 3) |
| `supportsQr` | Renderiza QR a partir de `qrPayload` | Documento imprime `verify_code` como texto |
| `hasCutter` | Corte automático | `cut` ignorado; UX pode pedir destaque manual |
| `paperWidthMm` | Largura útil (58/80 típico) | Informa a camada documental na renderização — não muda o adapter |

Regras de transporte:

1. `PrinterEndpoint` é **configuração local do tablet**, não campo de API —
   os campos de endereço (`host`/`port`, `devicePath`, `macAddress`) nunca
   trafegam no envelope de comandos nem no `print_job`.
2. Bluetooth não fixa perfil: SPP clássico ou BLE GATT é detalhe da
   implementação futura; o contrato só exige `macAddress` + capacidades.
3. Nenhum transporte tem garantia de entrega implícita: sucesso do `print()`
   = confirmação do dispositivo quando `canQueryStatus`, ou conclusão da
   transmissão sem erro quando cego — o `errorKind` reportado é sempre o
   **observável**, nunca o presumido (§5, regra 3).

## 4. Ciclo de estados do adapter

```
            printer_ref + endpoint configurados (pareamento local)
  unpaired ──────────────────────────────────────► disconnected
                                                      │ connect()
                                                      ▼
                                                  connecting ──falha──► disconnected
                                                      │ canal aberto
                                                      ▼
                                        ┌──────► ready ⇄ printing
                                        │          │ job falhou
                                        │          ▼
                                        └──────── fault
                                   ação corretiva / retry do operador
  fault ──(condição resolvida)──► disconnected;  disconnect() fecha o
                                  canal a partir de qualquer estado
```

| Estado | Significado | UX do operador |
|---|---|---|
| `unpaired` | Tablet sem `printer_ref` vinculado | "Nenhuma impressora vinculada" + ação **Parear**; operação do atrativo **segue** — documento é emitido e fica reimprimível |
| `disconnected` | Vínculo existe, canal fechado | "Impressora desconectada" + ação **Conectar**; jobs novos permanecem `requested` no servidor |
| `connecting` | Estabelecendo canal | "Conectando…" — indicador não bloqueante |
| `ready` | Canal aberto, apto a receber job | Ícone discreto de impressora ok; nenhum diálogo |
| `printing` | Job em transmissão/execução | "Imprimindo…" vinculado ao job corrente |
| `fault` | Última operação falhou ou perda persistente detectada | Mensagem por `errorKind` (§5) + ação corretiva + **Reenviar** |

Invariantes:

- A operação do atrativo **não bloqueia** na impressora (THREAT_MODEL
  §3.4-D): emissão do documento e registro do `print_job` acontecem antes da
  impressão física; `fault`/`disconnected` nunca impedem `receipt.issue` nem
  fecham turno.
- Reconexão automática é permitida (`connecting` sem gesto) quando o
  transporte suporta — Bluetooth em alcance, LAN após queda; o estado
  continua visível na UX e no heartbeat (§6).
- `disconnect()`/`fault` com job em voo devolvem `printerOffline` ao
  chamador — o job não fica órfão silencioso.

## 5. Erros — `errorKind` → UX → recuperação

`PrinterErrorKind` espelha um a um o enum `print_job.error_kind` de
`payment-print-events.md` §3 — o resultado do adapter vira `print.fail` sem
tradução:

| `errorKind` | Causa típica por transporte | Mensagem ao operador | Ação de recuperação |
|---|---|---|---|
| `paper_jam` | Sensor de travamento (transportes com status read) | "Papel travado — verifique a impressora" | Resolver fisicamente → **Reenviar** (`print.request`) |
| `paper_out` | Sensor de fim de papel | "Impressora sem papel" | Recarregar bobina → **Reenviar** |
| `printer_offline` | BT desconectado/fora de alcance; LAN sem resposta; USB removido | "Impressora fora do ar — verifique a conexão" | Reconectar/parear → **Reenviar** |
| `timeout` | Job excedeu o deadline (rede lenta, SPP travado, fila do dispositivo) | "Impressão não respondeu" | **Reenviar**; recorrente → diagnóstico de transporte |
| `adapter_error` | Falha de transporte/driver não classificável | "Falha de impressão" + detalhe técnico | **Reenviar**; recorrente → registrar `detail` e escalar |

Regras de erro:

1. `detail` é texto técnico curto (≤120 chars), **sempre sem PII** — mesmo
   princípio do `detail` de `peripherals[]` (`device-heartbeat.md` §3.1.1) e
   do `detail` do `print_job` (`pii`-adjacente, matriz §2).
2. Falha física **nunca** desfaz documento nem transação (invariante de
   `receipt.md` §6): `PrintResult` de falha vira `print.failed`, e o
   reenvio é `print.request` novo com o mesmo `reprint_count` — falha não é
   via nova (`payment-print-events.md` §6.1, D2).
3. Em transporte cego (`canQueryStatus=false`), causas físicas só se
   manifestam pelo sintoma observável: `paper_jam`/`paper_out` não podem ser
   declarados sem leitura real — reporta-se `timeout` ou `adapter_error`.
   A UX não inventa diagnóstico.
4. Retry interno do adapter (mesma tentativa de job) não gera evento nem
   `PrintResult` intermediário — só o resultado terminal é devolvido
   (§1, unidade de resultado).

## 6. Saúde observável → heartbeat mediado

`statusStream`/`queryStatus()` alimentam o `peripherals[]` do heartbeat do
tablet (`device-heartbeat.md` §3.1.1) — a impressora não bate por conta
própria. Mapeamento estado→`status` reportado:

| Condição do adapter | `status` no `peripherals[]` |
|---|---|
| `ready`/`printing` sem ressalva | `ok` |
| `ready` com aviso (ex.: papel acabando reportado pelo dispositivo) ou comunicação instável | `degraded` |
| `disconnected`/`connecting` persistente; `fault` por `printer_offline` | `unreachable` |
| `unpaired`, ou `canQueryStatus=false` sem dado novo | `unknown` |

Os limiares do servidor já estão fixados e não se redefinem aqui: 3 batidas
consecutivas `unreachable` rebaixam o periférico a `offline`
(`device-heartbeat.md` §6, linha `thermal_printer`).

## 7. Segurança — THREAT_MODEL §3.4 aplicado

| STRIDE | Mitigação fixada no modelo | Onde este contrato a ancora |
|---|---|---|
| **S** Spoofing | Impressão mediada pelo tablet autorizado; impressora nunca cliente direto | §1 — adapter sem credencial; injeção de job por host estranho é inócua porque toda impressão exige documento confirmado com `linked_ref` auditável (`receipt.md` §4.1) |
| **T** Tampering | Conteúdo nasce de transação confirmada; QR de conferência no corpo | §2 — `payload`/`qrPayload` vêm prontos da camada documental; o adapter não edita conteúdo |
| **R** Repudiation | `reprint_count` + trilha | §5 regra 2 — falha física não consome via; reimpressão continua ato auditado do documento |
| **I** Info disclosure | Payload mínimo no papel; descarte definido | §5 regra 1 — `detail` sem PII; o adapter **não retém** `PrintDocument` após resultado terminal (sem spool próprio além do buffer de transmissão) |
| **D** DoS | Fila local limitada e observável; falha nunca conclui transação | §4 invariantes + §9-D5 — fila local bounded; estado visível na UX e no heartbeat |
| **E** Elevation | Saída unidirecional sem credencial | §1 — `queryStatus` é telemetria somente-leitura do periférico, não canal de comando ao tablet/backend |

## 8. Stub Dart — contrato de tipos

O stub
[`lib/services/printer/printer_adapter.dart`](../../lib/services/printer/printer_adapter.dart)
fixa a interface em Dart puro (sem `flutter/*`, sem plugin, sem I/O):

```dart
abstract class PrinterAdapter {
  PrinterEndpoint get endpoint;
  PrinterCapabilities get capabilities;
  Stream<PrinterStatus> get statusStream;
  Future<void> connect();
  Future<void> disconnect();
  Future<PrinterStatus> queryStatus();
  Future<PrintResult> printDocument(PrintDocument document);
}
```

| Tipo | Papel |
|---|---|
| `PrinterTransport` | `lan` \| `usb` \| `bluetooth` (§3) |
| `PrinterEndpoint` | `printerRef` + campos de endereço por transporte (§3, regra 1) |
| `PrinterCapabilities` | `canDiscover`, `canQueryStatus`, `supportsQr`, `hasCutter`, `paperWidthMm` |
| `PrinterAdapterState` | `unpaired` … `fault` (§4) |
| `PrinterHealth` | `ok` \| `degraded` \| `unreachable` \| `unknown` — enum de `peripherals[]` (§6) |
| `PrinterErrorKind` | `paperJam` … `adapterError` — espelho 1:1 de `print_job.error_kind` (§5) |
| `PrintDocument` | `jobRef`, `payload`, `qrPayload`, `cut` (§2) |
| `PrintResult` | `ok()` \| `failure(errorKind, detail)` — resultado terminal único |
| `PrinterStatus` | `state` + `health` + `detail` + `observedAt` |

Regras do stub:

- `printDocument` **nunca lança** por falha de impressão — resolve
  `PrintResult.failure`. Lança `StateError`/`ArgumentError` apenas por erro
  de programação (chamada em estado inválido, documento malformado).
- `statusStream` emite o status corrente na assinatura e a cada transição —
   UX e heartbeat consomem o mesmo fluxo.
- O stub não é referenciado pelo app: não existe chamador, driver ou
  implementação — incluso para fixar o contrato de tipos junto ao código e
  validar a especificação com o analyzer.

## 9. Decisões e divergências registradas

| # | Registro | Encaminhamento |
|---|---|---|
| D1 | Adapter recebe documento **já renderizado** (`payload` + `qrPayload` opacos) — nenhum tipo de domínio na assinatura | Desacoplamento exigido pela issue: a mesma interface serve senha, recibo e futuro voucher; renderização fica na camada documental (fora de escopo) |
| D2 | `queryStatus` é telemetria somente-leitura do periférico — não é canal de comando | Ancora THREAT_MODEL §3.4-E (saída unidirecional) |
| D3 | Um `PrintResult` terminal por job; retries internos são invisíveis | Mesma regra de `print_job` (`payment-print-events.md` §3): o job é a unidade de resultado |
| D4 | Erros = espelho 1:1 de `print_job.error_kind` — nenhum erro novo inventado | Converte direto em `print.fail` sem camada de tradução; em transporte cego, só o observável é reportado (§5 regra 3) |
| D5 | Fila local bounded — proposta: **máx. 8 jobs pendentes** por adapter; recusa sinalizada ao domínio (`adapter_error` + `detail`), nunca silenciosa | Operationaliza "fila local limitada e observável" (THREAT_MODEL §3.4-D); limiar é proposta — confirmar na revisão da #87 |
| D6 | Bluetooth não fixa SPP × BLE; LAN não fixa protocolo de porta | Implementação futura escolhe o perfil; o contrato só exige endereço + capacidades declaradas |

## 10. Plano de validação

1. `flutter analyze` — zero diagnósticos novos do stub vs baseline
   (`tooling/ci/analyze_ratchet.sh`, baseline 112; nenhum `error`).
2. `dart format` — stub formatado (`tooling/ci/format_ratchet.sh` cobre
   `lib/`).
3. Cobertura do aceite da #87:
   - impressão de **senha/fila sem venda** — `queue_ticket` coberto em §2
     como `PrintDocument` genérico no mesmo canal;
   - **estados e erros mapeados a UX** — §4 (estado → UX) e §5
     (`errorKind` → mensagem → recuperação);
   - **nenhum driver/SDK** — diff contém spec + stub de tipos puros.
4. Revisão cruzada: `errorKind` vs `print_job.error_kind`
   (`payment-print-events.md` §3), `thermal_printer` não credenciado
   (`device-lifecycle.md` §2), enum `peripherals[].status`
   (`device-heartbeat.md` §3.1.1), THREAT_MODEL §3.4 linha a linha (§7).

## 11. Fora de escopo

- Implementação por transporte: driver ESC/POS real, SDK de fabricante,
  plugin Bluetooth/USB, código de conexão — tarefa futura de implementação.
- Renderização/layout do documento (tipografia, A5, 58/80 mm, QR) — camada
  documental que produz `PrintDocument`.
- Escolha de marca/modelo, compra ou configuração de impressora física —
  `#manual` (hardware).
- Quando imprimir (regras de negócio) — fixado em `receipt.md` §4 e
  `payment-print-events.md` §6; aqui só o "como entregar".
- API/backend, `print_job`, pareamento servidor-side — já contratados nas
  issues citadas.
- Cartografia/DRP — domínio separado.
