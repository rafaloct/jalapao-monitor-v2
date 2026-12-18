# Jalapão Monitor — apresentação completa aos autores citados

> Documento de apresentação (PT). Versão EN: `APRESENTACAO-AUTORES-EN.md`.
> Slides: `apresentacao-autores.html` / `apresentacao-autores.pdf`.
> Sem tração inventada: sem piloto contratado, sem cliente citável, sem receita.
> Validação em staging/mock não é operação em produção.

## Jalapão Monitor — apresentação aos autores citados

- Gestão de fluxo turístico em território remoto do Cerrado brasileiro
- Pesquisa de extensão UFT/FAPT/SEPLAN · TrioVia · repositório público
- Para autoras e autores que responderam ao pedido de texto completo da revisão sistemática: o que construímos, onde seu estudo entra, e o que ainda NÃO sabemos.

## 1 · O bioma: Cerrado, veredas e fervedouros

- Cerrado: savana tropical, segundo maior bioma do Brasil, hotspot de biodiversidade e 'caixa d'água' do país — nascentes de grandes bacias.
- Veredas: faixas úmidas ao longo de cursos d'água, com buritis (palmeiras), solo hidromórfico e alta fragilidade ao pisoteio e à compactação.
- Fervedouros: nascentes de água cristalina sobre areia fina; a pressão da água impede afundar. Capacidade física pequena e sensível: poucos banhistas por vez, ciclos curtos.
- Dunas, cachoeiras, cânions e lagoas completam um mosaico onde o atrativo é, ao mesmo tempo, ecossistema frágil e meio de vida local.

## 2 · O território do Jalapão (Tocantins)

- Região remota do leste do Tocantins: estradas de terra, longas distâncias em 4x4, conectividade intermitente ou ausente nos atrativos.
- Parque Estadual do Jalapão (PEJ) e entorno, com comunidades tradicionais — incluindo quilombolas —, pousadas familiares, restaurantes e condutores ambientais locais.
- Regulação local forte: acompanhamento por guia/condutor credenciado é obrigatório em atrativos naturais de Mateiros; grupos limitados (máx. 10 pessoas por profissional); cotas diárias e normas ambientais/municipais por atrativo.
- Turismo é renda relevante, mas a gestão ainda depende de papel, caderno e mensagens — a lotação real é invisível em tempo útil.

## 3 · O problema

- Sem contagem confiável na entrada, ninguém sabe — nem operador, nem prefeitura, nem turista — quantas pessoas estão num fervedouro agora, quanto falta para a cota, ou para onde redirecionar um grupo.
- Resultado: filas sem informação, atrativos acima do confortável/seguro, outros vazios, e nenhuma série histórica para planejar.
- Modelos da literatura pressupõem sensores, Wi-Fi denso ou bilhetagem digital. Aqui há um operador com um tablet, sem internet, contando grupos que chegam de 4x4.
- Pergunta de pesquisa: quanto da literatura de gestão de fluxo sobrevive a essa transferência — e o que precisa ser reinventado?

## 4 · A ferramenta em uma página

- Tablet Android offline-first no atrativo: conta entrada/saída de grupos, fila do fervedouro (fila → água → concluído, com timer), reservas e check-in em pousadas/restaurantes.
- Backend PocketBase: sincroniza quando há sinal (outbox transacional, idempotência, reconciliação entre tablets do mesmo atrativo).
- Hub web (Next.js): ocupação em tempo real, pipeline de fervedouros, fluxo horário, heatmap semanal, origem dos visitantes, exportação e dados agregados para gestão pública.
- Turista sem aplicativo: fila por QR e página pública da conta da estadia (/conta) para ver consumo e pedir refeição — sem cadastro e sem PII.

## 5 · Tablet de campo: offline é o caso normal

- Tudo funciona sem internet; a sincronização é oportunista e o operador vê 'sincronizado às HH:MM' — confiança explícita, não presumida.
- Dois tablets no mesmo atrativo convergem sem duplicar registros (sync-down + idempotência); lançamento após fechamento é rejeitado no outro aparelho.
- Desfazer exclusão/cancelamento em 30 s com evento compensatório auditado — nada se apaga, correção é evento.
- Interface para operador local, não para turista: alvos grandes, contraste WCAG AA, seleção por lista (nunca digitar quarto/nome).

## 6 · Hub e dados para gestão

- Coordenação vê todos os atrativos: quem está cheio, quem tem espaço, onde a fila cresce.
- Sugestão de destino próximo apenas se aberto, abaixo de 80% da cota e a até ~60 min de estrada 4x4 — regra explícita, não caixa-preta.
- Dados públicos são agregados; minimização de dados pessoais por desenho (LGPD), matriz de acesso por papel e território.
- Exportação e histórico por data para prefeitura/associação planejarem temporada, fiscalização e investimento.

## 7 · Folio: a conta da estadia (e o que ela não é)

- Folio é da estadia, não do turista: consumo de restaurante/cozinha lançado pelo operador, extrato itemizado, acerto total/parcial/misto, conta de agência por período.
- Saldo é sempre derivado dos lançamentos — nunca digitado. Estorno/correção/transferência são eventos compensatórios auditados.
- Página pública /conta/<token>: hóspede vê a conta e pede refeição com preço vindo do cardápio no servidor, cutoff configurável (padrão 16:00), sem expor dados pessoais.
- Quem vende é o atrativo/operador; a plataforma registra e facilita o acerto. Pagamento real via Mercado Pago ainda depende de CNPJ — validação até aqui é com mock e em staging, não é cobrança em produção.

## 8 · Governança, comunidades e privacidade

- Território tradicional exige aprovação comunitária (CLPI — consentimento livre, prévio e informado) antes de qualquer implantação; citação ou código pronto não substituem consentimento.
- Sem rastreio individual de turista, sem reconhecimento facial, sem PII no folio; foto e mídia passam por política e moderação.
- Papéis com escopo territorial (operador, coordenador, gestor, pesquisador) e regras de acesso testadas; conta de serviço do Hub com menor privilégio.
- O objetivo é dado agregado para decisão coletiva — não vigilância de visitante nem de trabalhador.

## 9 · Onde a literatura entra: abstração, não transplante

- Revisão sistemática com biblioteca de 335 entradas; estudos promovidos são mapeados por função/epic em docs/research/LITERATURE_MAP.md, com ressalvas de transferência.
- Exemplos recentes: limiares de adoção por ator (Treiblmaier) viram checklist de prospecção/piloto; contato sem fricção e fallback humano (Trihas; Cavada/Not) moldam fila e /conta; partilha de dados antes de 'big data' (Gajdošík); privacidade como desenho (Tussyadiah).
- Cada promoção registra: o que abstraímos, o que descartamos e por quê — incluindo estudos lidos e NÃO promovidos, com justificativa.
- Citação não é endosso, em nenhum dos sentidos. Acurácia reportada nos estudos não foi reproduzida localmente.

## 10 · Limites honestos (leia antes de comentar)

- Sem piloto de campo contratado, sem cliente citável, sem receita: a meta é entregar a um cliente/prefeitura, com associação comercial e atrativos participantes como objetivo até março/2027 — objetivo, não tração.
- Validação atual: testes automatizados, staging com dados sintéticos e tablets de bancada. Mock de pagamento não é Mercado Pago real; CNPJ em constituição bloqueia cobrança em produção.
- Contagem é manual e esparsa: erro humano, operador ausente e tablet sem bateria são modos de falha reais, não exceções.
- Indicador de pressão turística (#9/#11) segue lacuna aberta: não preenchemos com resumo nem advocacy.

## 11 · O que pedimos a você, autor(a)

- Comente nossa leitura do seu estudo: correção factual, ressalva de transferência para Cerrado/veredas e território remoto, discordância de interpretação ou sugestão de aplicação que perdemos.
- Especialmente: onde nossa abstração força seu modelo além do que ele sustenta? Que dado mínimo você exigiria antes de qualquer alegação?
- Canais: issue com template 'Comentário de autor(a) citado(a)', PR documental, ou resposta ao e-mail original — registramos com atribuição e sua autorização.
- Divergência não resolvida permanece registrada como divergência, no documento citado.

## 12 · Referências e portas de entrada

- Repositório: github.com/rafaloct/jalapao-monitor-v2 · Mapa de literatura: docs/research/LITERATURE_MAP.md
- Convite aos autores: docs/research/AUTORES-CONVIDADOS.md · Contribuir: CONTRIBUTING.md
- Sites: triovia.org · triovia.org/jalapao
- Obrigado por ter enviado o texto completo — esta apresentação é o retorno que vários de vocês pediram.
