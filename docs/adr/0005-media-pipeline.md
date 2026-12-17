# ADR 0005 — Arquitetura do pipeline de mídia (câmera → gateway → WebRTC/LL-HLS e snapshot)

- **Status:** `PROPOSTA` — tarefa [Issue #96](https://github.com/rafaloct/jalapao-monitor-v2/issues/96) (Epic [#10](https://github.com/rafaloct/jalapao-monitor-v2/issues/10), item 10.2 da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). **Aprovação humana obrigatória:** a aceitação desta ADR deve apontar explicitamente o **commit/versão revisado** (`AGENTS.md`, regra 2). Nenhuma câmera ou gateway é implementado aqui.
- **Data:** 2026-12-17
- **Escopo:** avaliar alternativas arquiteturais para entrega de **vídeo ao vivo sem histórico** (câmera/IP → gateway → WebRTC/LL-HLS) e **scheduler de snapshot científico (1/hora)** no contexto real de conectividade e custo do Jalapão, comparando opções *self-hosted* vs serviço gerenciado vs degradação por snapshot periódico.
- **Referências e dependências:**
  - Protocolo de privacidade de mídia (`docs/security/MEDIA_PRIVACY_PROTOCOL.md` — elaborado na [Issue #95](https://github.com/rafaloct/jalapao-monitor-v2/issues/95), `DRAFT`; aplicação real bloqueada pelas decisões D1–D4)
  - [Contrato `media_snapshot`](../contracts/media-snapshot.md) (#121 — `BLOCKED` até protocolo + D2/D3)
  - [ADR 0002 — Mídia do dia e câmera ao vivo](../adr/0002-midia-do-dia-e-camera-ao-vivo.md) (`PROPOSTA` para vitrine pública `/atrativos`)
  - [Threat Model](../security/THREAT_MODEL.md) (§3.5 — STRIDE de mídia/snapshots)
  - [Matriz de Acesso](../security/ACCESS_MATRIX.md) (#13 — papéis e escopo `pesquisa` / `display_tv`)

---

## 1. Contexto e restrições do Jalapão

1. **Conectividade de campo:** atrativos contam tipicamente com Starlink ou rádio/4G local; banda de upload contínua (2–4 Mbps por câmera 24/7) compete com a operação (tablets, pagamentos PIX, Wi-Fi de visitantes) e consome cota/energia (muitos locais usam energia solar/bateria).
2. **Separação obrigatória de produtos (`media_snapshot.md` §1, `THREAT_MODEL.md` §3.5):**
   - **Stream ao vivo (Produto A):** efêmero em memória, sem áudio, **zero gravação histórica (sem DVR/VOD)**, acesso restrito por papel/token.
   - **Snapshot científico (Produto B):** **1 imagem/hora**, mascarada e limpa de EXIF **antes** de gravar em `snapshot_store` dedicado e fisicamente/logicamente separado do gateway de stream, acessível apenas ao papel `pesquisa` (`pesquisador`).
3. **Orçamento restrito:** a infraestrutura atual do projeto opera com orçamento enxuto em VPS + GCP (`southamerica-east1`, referência de teto ~R$ 170/mês na fundação GCP descrita na ADR 0002).
4. **Proibição de biometria:** nenhum componente do pipeline pode rodar reconhecimento facial ou rastreamento de pessoas.

---

## 2. Alternativas arquiteturais avaliadas

### Alternativa A — Gateway *self-hosted* (MediaMTX) + *Pull sob demanda* + Scheduler isolado de snapshot

```text
[Câmera IP] ──(RTSP s/ áudio, máscara na borda)──► [Tunelamento privado / WireGuard]
                                                            │
      ┌─────────────────────────────────────────────────────┴──────────────────────┐
      ▼                                                                            ▼
[MediaMTX em container/VM dedicada]                                   [Snapshot Worker isolado]
  - WebRTC (baixa latência) + LL-HLS (fallback)                         - 1x/hora (cron BRT)
  - Buffer só em RAM (DVR/record desligados)                            - Lê 1 keyframe RTSP
  - Pull on-demand (só puxa quando há ≥1 viewer autenticado)            - Aplica máscara + strip EXIF + downscale
  - Autenticação por token curto/HMAC (sem RTSP público)                - Grava em snapshot_store separado (WORM/bucket)
                                                                        - Emite snapshot.capture para API v1
```

- **Como funciona:** a câmera na guarita aplica *privacy mask* estática no firmware e expõe RTSP sem áudio dentro de túnel privado (ex.: WireGuard). O MediaMTX roda em modo **on-demand (`sourceOnDemand`)**: só puxa fluxo da câmera quando há ao menos um espectador autorizado conectado (ou quando o scheduler acorda 1×/hora para capturar 1 frame). Gravação/DVR fica desabilitada no MediaMTX (`record: false`).
- **Vantagens:**
  - **Controle total de privacidade e zero DVR:** nenhuma terceira parte externa recebe fluxo bruto; fácil provar em auditoria que o buffer é volátil em RAM.
  - **Economia drástica de banda:** com `sourceOnDemand`, o upload contínuo na Starlink do atrativo cai para quase zero quando ninguém está assistindo (apenas 1 frame/hora + sessões sob demanda).
  - **Custo fixo previsível:** ~R$ 40–120/mês numa VM dedicada separada do PocketBase/Hub para 5–15 câmeras concorrentes moderadas.
- **Riscos e custos:**
  - Exige manutenção operacional (atualizações MediaMTX, TLS/TURN para WebRTC atrás de NAT, monitoramento de CPU/banda se muitos espectadores simultâneos abrirem o stream).
  - Sem CDN, dezenas de espectadores simultâneos no mesmo servidor saturam o link da VM — mitiga-se com limite estrito de conexões por papel/atrativo (`THREAT_MODEL` §3.5-D) ou servindo LL-HLS atrás de cache HTTP de curta duração (segmentos de 1–2 s em memória).

### Alternativa B — Serviço gerenciado de vídeo (ex.: Cloudflare Stream / Livepeer / Mux) + Worker de snapshot

- **Como funciona:** a câmera (ou um pequeno *relay* local) envia RTMPS/SRT continuamente para o provedor gerenciado, que transcodifica e entrega WebRTC/LL-HLS em escala global via CDN. Um worker separado consome a URL de thumbnail/frame ou a câmera diretamente para gravar no `snapshot_store`.
- **Vantagens:**
  - Escala elástica de espectadores (CDN absorve centenas de acessos públicos sem derrubar o servidor do projeto); baixa carga de manutenção de mídia.
  - Baixa latência e compatibilidade ampla em navegadores móveis.
- **Riscos e custos:**
  - **Upload contínuo 24/7 na ponta:** protocolos push (RTMPS/SRT) empurram vídeo o tempo todo (~1,5–3 Mbps contínuos ≈ 500–950 GB/mês por câmera), penalizando planos com franquia/energia rural.
  - **Custo variável por minuto ingerido/entregue:** inviável para 10+ câmeras sempre ligadas dentro do orçamento atual (estimativa rápida: centenas de dólares/mês ao escalar minutos assistidos + armazenamento).
  - **Risco de governança/privacidade (D1/D3):** tráfego passa por servidor de terceiro; requer contrato formal como Operador LGPD (**D1**) e garantia contratual de desabilitação completa de DVR/retenção automática no provedor.

### Alternativa C — Faseamento conservador: Snapshot periódico de baixa frequência + MediaMTX apenas para papéis internos (piloto controlado)

- **Como funciona:**
  - **Fase 1 (padrão de baixo custo e banda):** sem stream de vídeo contínuo para o público; a câmera ou gateway local envia apenas o snapshot horário científico (`pesquisa`, mascarado) e, se aprovado na ADR 0002/D3, um quadro atualizado a cada 5–15 min para vitrine (sem histórico de quadros anteriores no bucket público).
  - **Fase 2 (piloto restrito):** MediaMTX *self-hosted* com `sourceOnDemand` via WebRTC/LL-HLS habilitado apenas para 1–2 atrativos piloto e restrito a `coordenador`/`gerente` antes de qualquer abertura pública.
- **Vantagens:**
  - Consumo mínimo de banda no campo, zero risco de explosão de tráfego ou custo de egress, tempo hábil para validar *privacy masks* e decisões **D1–D4** com risco mínimo.
- **Riscos e limitações:**
  - Não entrega "vídeo em movimento" imediato na Fase 1 (apenas fotografia recente), o que pode frustrar expectativa de câmera ao vivo caso o mantenedor exija movimento contínuo desde o início.

---

## 3. Comparativo consolidado

| Critério | Alt. A — MediaMTX self-hosted (`on-demand`) | Alt. B — Serviço gerenciado (CF Stream / Mux) | Alt. C — Faseamento (Snapshot + Piloto MediaMTX) |
|---|---|---|---|
| **Custo mensal (10 atrativos)** | Baixo e fixo (~US$ 10–25/mês VM isolada) | Alto/variável (US$ 100–400+/mês com 24/7 + egress) | Mínimo na Fase 1 (< US$ 5/mês); igual à Alt. A na Fase 2 |
| **Consumo de banda no atrativo** | Baixo (só sob demanda + 1 frame/h) | Alto (push contínuo 24/7 por câmera) | Muito baixo (1–12 frames/h na Fase 1) |
| **Conformidade "zero histórico" no stream** | Alta (controle direto, `record: false` em RAM) | Média (depende de configuração/Operador terceiro) | Máxima na Fase 1; alta na Fase 2 |
| **Separação stream × `snapshot_store`** | Nativa (processos e buckets distintos) | Exige worker separado e atenção a DVR do provedor | Nativa |
| **Escala para público massivo** | Limitada ao link da VM (requer limite de viewers) | Alta (CDN global) | Alta para snapshots (CDN/bucket); controlada para vídeo |
| **Complexidade operacional** | Média (VM + TURN/TLS + túnel privado) | Baixa no vídeo, média na governança/custos | Baixa inicialmente; progressiva |

---

## 4. Decisão proposta (para aprovação humana)

**Propõe-se adotar a Alternativa C evoluindo para a Alternativa A** (pipeline *self-hosted* com MediaMTX em modo *on-demand* + *scheduler* isolado de snapshot):

1. **Arquitetura alvo do stream:** câmera IP (sem áudio, *privacy mask* em firmware) → túnel privado → **MediaMTX** em container isolado (sem compartilhamento de host/volume com o PocketBase), com `record: false` (apenas buffer em RAM), `sourceOnDemand: true`, entrega primária **WebRTC** (com **LL-HLS** como fallback) e controle de acesso por token curto autenticado.
2. **Arquitetura alvo do snapshot científico:** *scheduler* independente (1×/hora no horário operacional BRT) que lê 1 frame, aplica máscara, remove EXIF/GPS, reduz resolução **antes da escrita**, grava exclusivamente no **`snapshot_store`** isolado (`pesquisa`) e registra o evento `snapshot.capture` (`media-snapshot.md`).
3. **Estratégia de implantação em fases:** iniciar com captura mínima/piloto restrito (Alternativa C) para validar banda Starlink, estabilidade de túnel e eficácia das máscaras antes de ampliar audiência ou número de câmeras.
4. **Limites preservados:**
   - **Proibição de uso antes do gate:** esta ADR **não libera** instalação nem captura real; depende da aprovação do protocolo de privacidade (#95) e das decisões institucionais **D1–D4**.
   - **Independência de domínio:** falha de câmera ou gateway **nunca** bloqueia o app de campo, o sync ou o check-in no atrativo.

---

## 5. Registro de aprovação (a preencher pelo mantenedor)

- **Estado atual:** `PROPOSTA` — aguardando revisão do mantenedor na Issue [#96](https://github.com/rafaloct/jalapao-monitor-v2/issues/96) e decisão conjunta com [#95](https://github.com/rafaloct/jalapao-monitor-v2/issues/95).
- **Para aprovar:** registrar comentário na Issue #96 informando o **SHA do commit** revisado desta ADR e autorizando (ou ajustando) o início da Fase 1/2.
