# Tutorial de uso e distribuição — Jalapão Monitor

Guia operacional para quem **usa** o tablet no atrativo e para quem
**distribui/mantém** a frota. Escrito para linguagem de campo: cada seção
responde "o que eu faço?" em passos numerados.

---

## Parte 1 — Uso no atrativo (monitor de campo)

### 1.1. O que cada tipo de atrativo mostra

O app escolhe a tela certa pelo **tipo do local** cadastrado no Hub:

| Tipo do local | Tela | O que o monitor faz |
|---|---|---|
| `fervedouro` | Painel de fila/água | NOVO GRUPO entra na fila → grupo desce p/ água (máx. de banhistas) → concluído |
| `cachoeira`, `praia_fluvial`, `barreira_controle`, `atrativo_cultural`, `loja`, `fazenda`, `chacaras` | Contador | Registra CHEGOU/grupo e saída; ocupação ao vivo |
| `restaurante`, `pousada` | Reservas | Reserva/check-in/check-out + comanda (restaurante) ou diária (pousada) |

### 1.2. Primeira configuração (só na primeira vez)

1. Ligue o tablet e abra o **Jalapão Monitor**.
2. **Passo 1 de 2** — digite o ID do tablet conforme a etiqueta (ex.: `TAB-01`) e toque em **SALVAR E INICIAR**.
3. **Passo 2** — escolha o local na lista (os atrativos vêm cadastrados do servidor; toque no nome do seu atrativo).
4. Pronto: a tela operacional abre e o selo **Sync OK** no topo confirma a sincronização. Não precisa internet para registrar — tudo fica no tablet e sincroniza quando houver sinal (atenção: a primeira carga de locais precisa de sinal uma vez).

### 1.3. Operar o dia a dia (fervedouro)

1. Grupo chegou → **+ NOVO GRUPO** → informe quantas pessoas.
2. Quando houver vaga na água, o grupo da fila é chamado — arraste/toque para descer.
3. Ao sair da água, conclua o grupo. O ciclo de banho (ex.: 20min + 5min fotos) controla o ritmo; o semáforo no topo mostra LIVRE/ATENÇÃO/LOTADO.

### 1.4. Cobrança de entrada opcional (nunca é obrigatória)

**Importante:** cobrança é **opt-in por local** e **nunca bloqueia o acesso**.
O registro de entrada acontece normalmente com ou sem pagamento.

- Se o local **não** tem cobrança ativada, nada muda: a tela é exatamente a mesma de sempre.
- Se o local tem cobrança ativada (`external` ou `mp_link`), **depois** de registrar o grupo o app **oferece** uma cobrança de entrada:
  1. O painel mostra o valor (preço da entrada × número de pessoas).
  2. **PIX (`mp_link`)**: aparece o QR na tela para o turista pagar; o sistema confirma sozinho e emite o ticket automaticamente.
  3. **Pagamento externo (`external`)**: o turista pagou em dinheiro/maquininha própria — o monitor toca em "registrar pagamento externo" e o ticket é emitido.
  4. **Pular**: se o turista não quiser/puder pagar ali, o monitor simplesmente fecha o painel — a entrada já está registrada e o fluxo segue normal.
- O ticket (formato TLP1, com QR) serve para o turista apresentar em outro ponto do atrativo; a verificação é pela tela **Verificar ticket** no menu.

### 1.5. Trocar de local / sincronizar

- **Trocar local**: ícone de setas (⇄) no topo → confirmar — os dados ficam salvos no tablet.
- **Sync OK / erro**: o selo no topo indica a última sincronização. Sem sinal, continue operando normalmente.

---

## Parte 2 — Distribuição e frota (coordenação técnica)

### 2.1. Visão geral da cadeia

```
build do APK (staging/production) → painel Headwind MDM → tablets instalam sozinhos (OTA)
```

Não é preciso cabo nem ir ao atrativo para atualizar o app depois do enrolamento inicial.

### 2.2. Preparar um tablet novo (uma vez, com cabo)

1. Ative **opções de desenvolvedor + depuração USB** no tablet e conecte ao PC.
2. Instale o agente Headwind: `adb install hmdm-agent.apk`.
3. Abra o agente e conceda as permissões (fontes desconhecidas + administrador do dispositivo).
   - **Xiaomi/MIUI**: desative "otimização MIUI" antes (`adb shell settings put secure miui_optimization 0`) e confirme o aviso com countdown.
   - **Samsung**: o Play Protect pode bloquear a 1ª instalação OTA — expanda "mais detalhes" → "instalar sem análise".
4. No painel `https://jalapao-mdm.ipexdesenvolvimento.cloud`, abra a configuração da frota e mostre o **QR de enrollment**; no agente do tablet, escaneie o QR (ele já aponta o servidor certo) e informe o ID do dispositivo (ex.: `tab-jalapao-03`).
5. O tablet aparece no painel em segundos. Detalhes e gotchas: [operations/HEADWIND-MDM-SETUP.md](operations/HEADWIND-MDM-SETUP.md) §9.

### 2.3. Publicar uma atualização do app (OTA)

1. Gere o APK com o ambiente certo — **sempre** com o dart-define, senão o app aponta para `localhost` e não sincroniza nada:
   ```bash
   flutter build apk --release --flavor staging \
     --dart-define-from-file=env/staging.local.json
   ```
   (produção: `--flavor production` + `env/production.local.json`)
2. No painel Headwind: **Aplicativos → Adicionar** → suba o APK (package `br.gov.to.jalapao.jalapao_monitor` / `.staging`).
3. Vincule a versão à configuração da frota. Os tablets baixam e instalam sozinhos no próximo ciclo de sync (segundos a poucos minutos).
4. Confirme no painel: cada dispositivo mostra a versão instalada.

### 2.4. Cadastrar atrativos (Hub / PocketBase)

- O catálogo-base dos atrativos do Jalapão já está pré-carregado no servidor (108 registros de dados públicos CADASTUR/OSM — ver `data/catalog/atrativos_jalapao_seed_v1.json` e `ops/pocketbase/seed_atrativos.py`).
- **Cadastro em campo** continua valendo: places novos nascem `pending` e passam pela aprovação do gestor; atrativos em áreas comunitárias seguem a trilha CLPI (aprovação comunitária) antes de virar `active`.
- O tablet só lista locais `active` — se um local não aparece no seletor, verifique o status no Hub.

### 2.5. Ativar cobrança em um local (opt-in)

1. No Hub/PocketBase, edite o place: `payments_mode` = `external` (pagamento por fora) ou `mp_link` (PIX Mercado Pago) — `off`/vazio = comportamento original.
2. Cadastre os produtos em `ticket_products` (nome, preço em centavos) para o local.
3. Para `mp_link`, o local precisa antes ter conta MP vinculada no pay-api (fluxo OAuth do plano de pagamentos) — caso contrário o app cai no fallback de pagamento externo automaticamente.
4. Documentação completa do desenho: [payments/PLANO-PAGAMENTOS-SPLIT.md](payments/PLANO-PAGAMENTOS-SPLIT.md).

### 2.6. Limites conhecidos de campo

- **1 tablet por atrativo** — dois tablets no mesmo local podem duplicar registros na janela de sync.
- MQTT do MDM em staging usa polling HTTP (push instantâneo pendente) — não afeta a operação do app.
- Resíduos de teste `__probe*` no staging são artefatos de validação, ignorar.
