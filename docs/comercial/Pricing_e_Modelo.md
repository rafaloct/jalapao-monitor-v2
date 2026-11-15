# Jalapão Monitor — Pricing e Modelo de Receita

> **Status:** proposta interna para validação. Números em BRL são estimativas de
> posicionamento B2G — ajustar com custo real de implantação e disposição a
> pagar de cada município. Nada aqui é oferta formal.

## Princípios

- **Começar pelo piloto** — o primeiro território gera o case que vende os
  demais. Não cobrar o piloto (ou custo simbólico) em troca de dados de
  referência e depoimento.
- **Preço por território, não por usuário** — o valor está no dado consolidado,
  não no número de tablets.
- **Recorrência > one-time** — licença anual + relatórios cria receita
  previsível erelationship contínuo.
- **Custo de implantação separado** — hardware, treinamento e configuração não
  se diluem na mensalidade.

## Tiers de licenciamento (por município/território/ano)

| Tier | Perfil | Atrativos monitorados | Preço anual (ref.) | Inclui |
|---|---|---|---|---|
| **Piloto** | 1 território, validação | até ~10 | R$ 0–12 mil (subsidiado) | implantação + suporte |
| **Essencial** | município pequeno | até 15 | R$ 24–36 mil/ano | licença + hub + suporte |
| **Profissional** | município médio / ATO regional | até 40 | R$ 48–72 mil/ano | + relatórios, multi-unidade, onboarding |
| **Territorial/Estado** | consórcio intermunicipal | ilimitado | sob consulta | + consolidação, API, SLA |

> Faixas ancoradas em SaaS B2G brasileiro (R$ 2–6 mil/mês equivalente). Validar
> contra orçamento de secretaria e prazo de licitação/pregão quando aplicável.

## Serviços one-time (receita de implantação)

| Item | Ref. |
|---|---|
| Implantação + configuração inicial | R$ 8–20 mil |
| Kit de campo (tablets + suporte de coleta) | R$ 5–15 mil (repassar custo) |
| Capacitação de monitores/gestores (1–2 dias) | R$ 3–8 mil |
| Customização / integração com portal da prefeitura | sob consulta |

## Assinatura de inteligência (upsell)

Relatórios periódicos e painéis executivos sob demanda: sazonalidade, origem de
visitantes, ocupação por atrativo, comparativo ano a ano. Pode ser vendida à
prefeitura, à ATO ou a financiadores (FAPTO/FUNDTUR-style) como evidência de
impacto — **é aqui que o dado vira receita recorrente de maior margem**.

## Billing

Caminho técnico já existente: checkout **Pix** do `triovia-portal` (em
produção). Assinatura/licença pode ser emitida como pedido Pix recorrente ou
cobrança avulsa por período. Detalhes em
`docs/proposals/MONETIZATION_PRODUCTIZATION.md` §3.5.

## Riscos de pricing

- **Venda pública (licitação)** — prefeituras podem exigir pregão; preparar
  catálogo e documentação para fornecedor.
- **Sazonalidade** — destinos têm alta/baixa temporada; oferecer pausa ou
  plano "temporada".
- **Dado como ativo público** — se o dado for insumo de plano de manejo
  público, precificar o *serviço* (coleta+painel+relatório), não o dado bruto.
