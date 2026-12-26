# Recomendação e evidência — revisão Nikas/Sanjuán (2026-12-26)

Respostas dos autores à devolutiva da revisão sistemática. Citação não é
endosso; resumo de Sanjuán registrado com atribuição, conforme autorizado.

## Nikas — regra + LLM complementares
- Regra define conjunto viável/conforme política: aberto, cota ≤80%,
  deslocamento, acessibilidade, orçamento, CLPI/travas existentes.
- LLM só fraseia/personaliza dentro do conjunto; citar id fora dele é
  inválido (`llmPhraseAllowed`). Listar ≠ recomendar segue valendo
  (`nearby-attractions.md`, `daily-offers.md`): sem destaque único que
  crie comboio; DMO pode orientar a áreas menos desenvolvidas só com
  acessibilidade/segurança/transporte/serviços verificados.
- Perfil progressivo: feedback imediato aceitar/rejeitar/modificar
  refina pesos de interesse (`applyFeedback`), sem PII, offline-first.
- Validação: entrevistas em profundidade (IPA) antes de claim de
  eficácia; feedback + comportamento observado; sem limiar universal
  de amostra — desenho conforme claim. Piloto pequeno = evidência
  qualitativa, não eficácia de personalização.

## Sanjuán — contrafactual honesto sem econometria
Reportar lado a lado, em **noites**:
1. Motivo principal declarado cultural (comparável a pesquisas oficiais).
2. Contrafactual declarado: sem a oferta cultural específica, viria
   igual / menos noites (quantas) / não viria → noites dependentes.
3. Benchmark idêntico para atrativo natural (ex.: fervedouros fechados)
   contra inflação de autorrelato; cultura ≈ benchmark = alerta.
Faixa defensável = intervalo entre (1) e (2) quando convergem
(`counterfactualNights`). Não transferir modelo nem números espanhóis.

## Correção bibliográfica
Terceira autora: **Theodora Antonopoulou** (sobrenome Antonopoulou).

Código: `hub/src/lib/recommendation-evidence.ts` + testes. Sem gate:
não liga LLM, não coleta dado real, não muda produção.
