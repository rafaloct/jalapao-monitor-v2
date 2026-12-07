# Contrato — Posição de fila no celular do turista (`queue_ticket` / notificação)

- **Status:** `DRAFT` — spec da onda CAMPO (`QUEUE-01`). Depende do fluxo fila→água existente e, opcionalmente, do `PrinterAdapter` (`PRN-01`) para o ticket impresso com QR.
- **Fundamento:** `RELATOS-DINAMICAS-JALAPAO.md` síntese #12 — a dor nº 1 do destino é a fila opaca de 1–3h; síntese #1 — a entidade da fila é o GRUPO (`G-###`), não a pessoa.

## 1. O "cruzamento" interno — uma chave, quatro consumidores

O código efêmero de grupo `G-###` (AUD-3, já implementado) é a chave de junção única:

```
G-042 ──┬── Tablet do monitor (fila/água/saída)
        ├── Telão/TV (/tv?place=…, rota existente TV-1)
        ├── Celular do turista (/fila/<token> — esta spec)
        └── Pousada/agência (origem do grupo; futuro compartilhamento)
```

Dados cruzados por `group_id` + `place_id` + stream de eventos `place_visits` — **nenhuma fonte nova de verdade**: o celular lê a mesma projeção que o tablet escreve.

## 2. Ticket e token

- No check-in do grupo, o sistema emite `queue_token` (opaco, alta entropia, sem PII — `N7`/`N9` da ACCESS_MATRIX) vinculado ao `group_id`.
- **Com impressora (PRN-01):** recibo não-fiscal (GH-85) com `G-###` grande + QR `https://jalapao.ipexdesenvolvimento.cloud/fila/<token>`.
- **Sem impressora:** monitor informa `G-###` verbalmente; turista abre `/fila` e digita o código (lookup público, somente leitura, retorna posição — nunca outros grupos por nome).

## 3. Página `/fila/<token>` (Hub, projeção pública sanitizada)

Mostra, com tipografia grande e zero cadastro:
- `G-###` e nome do atrativo
- **Posição na fila** (nº de grupos à frente) ou estado `na água` / `concluído`
- **Estimativa de espera** (§4)
- Regra local visível (ex.: "20 min por grupo quando há fila")
- Auto-refresh 30–60s; PWA cache-first para funcionar com sinal intermitente

Restrições (LGPD/minimização): zero nomes, zero PII de outros grupos (posição é por código próprio), zero `actor_id`/`device_id` na resposta.

## 4. Estimativa de espera

`wait_est = grupos_a_frente × mediana_movel(ciclo_local)` onde `ciclo_local` = mediana dos últimos N=10 `water_at → exited_at` do `place_id` (fallback: `bath_time_limit` configurado; piloto mediu ~21 min). Atualizada a cada evento; exibida como faixa ("~40–60 min") — nunca precisão falsa.

## 5. Canais de notificação (degradados por conectividade real)

| Canal | Cobertura | Implementação |
|---|---|---|
| Ticket QR + telão + verbal | **100%** (zero sinal) | PRN-01 + rota `/tv` existente |
| Wi-Fi local (Starlink) | crescente nos atrativos | PWA polling 30–60s; **Web Push API** (Android Chrome, sem app instalado) quando o grupo é chamado |
| Pós-sinal (vila/pousada) | turista fora do local | Webhook → Triovia WhatsApp Cloud API: "seu grupo entrou na água / faltam ~2 grupos" — integração Fase 2, opcional por atrativo |

## 6. Estado de espera inteligente (das dinâmicas reais)

- **Reentrada** ("voltar pro fim da fila") preserva o token — posição recalcula, página reflete.
- **Saída parcial** (grupo sai para fotos e volta) suspende cronômetro e mantém posição.
- **Comboio**: grupos do mesmo comboio recebem tokens sequenciais — a página pode mostrar "seu comboio: grupos 42–47".

## 7. Fora de escopo

- Cadastro/login do turista, app instalado, notificações push FCM nativas, dados pessoais, integração com voucher fiscal/TTS (flag opcional futura — síntese #10).
