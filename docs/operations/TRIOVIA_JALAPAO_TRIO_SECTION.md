# Seção do Trio de Pesquisadores — `triovia.org/jalapao` e entrega mínima no Hub

- **Data da verificação:** 2027-01-01
- **Workspace atual:** `rafaloct/jalapao-monitor-v2` (branch `main` a partir de `61a9424`).

---

## 1. Localização e bloqueio de repositório (`triovia.org/jalapao`)

A página pública `https://triovia.org/jalapao/` **não vive em `rafaloct/jalapao-monitor-v2`**. Evidências verificadas:

1. **Rotas do Hub (`hub/src/app/`):** este repositório publica `jalapao.triovia.org` e `guia.triovia.org` (`/`, `/atrativos`, `/baixar`, `/cadastro-atrativo`, `/conta/[token]`, `/fila`, `/guia`, `/login`, `/pagamentos`, `/painel`, `/participar`, `/tv`). Não existe rota `/jalapao` neste código.
2. **Documentação de estado (`docs/operations/ESTADO_E_RETOMADA.md`):** registra que `triovia.org/jalapao/...` pertence ao **Portal TrioVia** (repositório separado).
3. **Acesso GitHub neste ambiente (`gh api user/repos`):** o token atual lista apenas 8 repositórios (`rafaeltriovia/neruds-control-center`, `rafaloct/jalapao-monitor-v2`, `argon-viabilidade-grafos`, `ipex_lms_beta`, `jalapao-monitor`, `monitor-jalapao`, `STAGING_DRUPAL`, `territorio-vivo`). O repositório do **Portal TrioVia** não está montado nem acessível neste workspace.

**Entrega mínima aplicada neste repositório:**
- Componente reutilizável, acessível, responsivo e multilíngue (PT/EN/ES) `hub/src/components/TrioPesquisadores.tsx` + dados/i18n em `hub/src/lib/trio-pesquisadores.ts` + testes unitários em `hub/tests/trio-pesquisadores.test.ts`, publicado em `jalapao.triovia.org/participar` (`hub/src/app/participar/page.tsx`).
- Trecho HTML/CSS pronto para aplicação direta no repositório do **Portal TrioVia** (`triovia.org/jalapao`), alinhado aos tokens visuais observados ao vivo na página e inspirado no layout de cartões do Portal NERUDS (`neruds.org/pesquisadores`).

**Próximo passo exato para concluir em `triovia.org/jalapao`:**
1. Abrir o repositório do **Portal TrioVia** onde reside `triovia.org/jalapao/index.html` (ou template equivalente).
2. Inserir a seção HTML/CSS da §3 logo abaixo de `[07 · PESQUISA APLICADA]` / `[EQUIPE DO PROJETO]` (ou substituindo/complementando a área do trio).
3. Publicar o deploy do Portal TrioVia e validar visualmente em desktop e mobile.

---

## 2. Verificação oficial no Currículo Lattes (sem homônimos)

Todos os três currículos oficiais foram consultados diretamente em `busca-cv-lattes.cnpq.br` em 2027-01-01, cruzados com o Corpo Docente da UFT e o Portal NERUDS (`neruds.org/pesquisadores`):

| Pesquisador(a) | Currículo Lattes oficial | Itens autorizados | Verificação Lattes | Observações / Ressalvas |
|---|---|---|---|---|
| **Juliana Aguiar de Melo** | `https://lattes.cnpq.br/5805373467410920` (atualizado 11/11/2026) | Economista pela UFV; mestra pela UFT; doutora pelo IPPUR/UFRJ; professora adjunta; vice-coordenadora do NERUDS | **Todos confirmados** | Graduação em Ciências Econômicas (UFV, 2000–2005), Mestrado em Desenvolvimento Regional (UFT, 2010–2012) e Doutorado em Planejamento Urbano e Regional (UFRJ/IPPUR, 2018–2024) constam em *Formação acadêmica/titulação* e *Biografia*. "Professora Adjunta" e "vice-coordenadora do NERUDS/UFT" constam na *Biografia* oficial do Lattes (nos campos estruturados de atuação profissional consta a carreira genérica "Professor Magistério Superior"). Sem conflito de homônimos. |
| **Rafael Luciano da Silva** | `https://lattes.cnpq.br/8960803734824510` (atualizado 24/12/2026) | Graduando em Administração | **Confirmado** | Consta em *Formação acadêmica/titulação* (`2024 Graduação em andamento em Administração`) e na *Biografia* oficial. |
| **Cleiton Silva Ferreira Milagres** | `https://lattes.cnpq.br/5595459844030311` (atualizado 06/12/2026) | Doutor em Desenvolvimento Regional | **Confirmado** | Consta em *Formação acadêmica/titulação* (`2016 - 2020 Doutorado em Desenvolvimento Regional`) e na *Biografia* oficial. |

> **Regra editorial aplicada:** tanto no Hub quanto no trecho pronto para `triovia.org/jalapao`, são publicados **somente** os dados listados acima, sem acrescentar instituições, cargos ou títulos não autorizados.

---

## 3. Trecho pronto para aplicação em `triovia.org/jalapao` (Portal TrioVia)

Inspirado nos cartões do Portal NERUDS (`neruds.org/pesquisadores`: avatar circular à esquerda, coluna tipográfica limpa à direita, link direto ao perfil/Lattes) e adaptado aos tokens observados em `triovia.org/jalapao` (`#FBF9F5`, `#141E22`, `#C85A17`, `#0B4F59`, `Space Grotesk`, `Plus Jakarta Sans`, `JetBrains Mono`, borda `2px solid #141E22`):

```html
<section id="trio-pesquisadores" aria-labelledby="trio-pesquisadores-titulo" class="trio-section">
  <div class="trio-container">
    <p class="trio-tag">TRIO DE PESQUISADORES · REFERÊNCIA NERUDS</p>
    <h2 id="trio-pesquisadores-titulo" class="trio-title">Quem idealiza, pesquisa e mantém o projeto.</h2>
    <p class="trio-lead">Formação e vínculos conferidos no Currículo Lattes oficial.</p>

    <ul class="trio-grid">
      <li class="trio-card">
        <div class="trio-avatar" aria-hidden="true">JM</div>
        <div class="trio-body">
          <h3 class="trio-name">Juliana Aguiar de Melo</h3>
          <p class="trio-bio">Economista pela UFV; mestra pela UFT; doutora pelo IPPUR/UFRJ; professora adjunta; vice-coordenadora do NERUDS.</p>
          <a class="trio-link" href="https://lattes.cnpq.br/5805373467410920" target="_blank" rel="noopener noreferrer">Currículo Lattes</a>
        </div>
      </li>

      <li class="trio-card">
        <div class="trio-avatar" aria-hidden="true">RS</div>
        <div class="trio-body">
          <h3 class="trio-name">Rafael Luciano da Silva</h3>
          <p class="trio-bio">Graduando em Administração.</p>
          <a class="trio-link" href="https://lattes.cnpq.br/8960803734824510" target="_blank" rel="noopener noreferrer">Currículo Lattes</a>
        </div>
      </li>

      <li class="trio-card">
        <div class="trio-avatar" aria-hidden="true">CM</div>
        <div class="trio-body">
          <h3 class="trio-name">Cleiton Silva Ferreira Milagres</h3>
          <p class="trio-bio">Doutor em Desenvolvimento Regional.</p>
          <a class="trio-link" href="https://lattes.cnpq.br/5595459844030311" target="_blank" rel="noopener noreferrer">Currículo Lattes</a>
        </div>
      </li>
    </ul>
  </div>
</section>

<style>
  .trio-section { background: #FBF9F5; color: #141E22; padding: 48px 20px; }
  .trio-container { max-width: 1120px; margin: 0 auto; }
  .trio-tag { font-family: 'JetBrains Mono', monospace; font-size: 0.78rem; font-weight: 700; letter-spacing: 0.06em; color: #0B4F59; margin: 0 0 8px; }
  .trio-title { font-family: 'Space Grotesk', sans-serif; font-size: clamp(1.5rem, 2.8vw, 2.1rem); line-height: 1.2; margin: 0 0 8px; }
  .trio-lead { font-family: 'Plus Jakarta Sans', sans-serif; color: #3A4146; margin: 0 0 24px; }
  .trio-grid { list-style: none; padding: 0; margin: 0; display: grid; gap: 18px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
  .trio-card { display: flex; align-items: flex-start; gap: 16px; background: #FFFFFF; border: 2px solid #141E22; border-radius: 14px; padding: 20px; box-shadow: 4px 4px 0 #141E22; }
  .trio-avatar { flex: 0 0 56px; width: 56px; height: 56px; border-radius: 9999px; background: #0B4F59; color: #FBF9F5; display: flex; align-items: center; justify-content: center; font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 1.05rem; border: 2px solid #141E22; }
  .trio-body { min-width: 0; }
  .trio-name { font-family: 'Space Grotesk', sans-serif; font-size: 1.05rem; font-weight: 700; margin: 0 0 6px; color: #141E22; }
  .trio-bio { font-family: 'Plus Jakarta Sans', sans-serif; font-size: 0.92rem; line-height: 1.5; color: #3A4146; margin: 0 0 12px; }
  .trio-link { display: inline-flex; align-items: center; min-height: 44px; font-family: 'Plus Jakarta Sans', sans-serif; font-size: 0.88rem; font-weight: 700; color: #C85A17; text-decoration: underline; text-underline-offset: 3px; }
  .trio-link:hover, .trio-link:focus-visible { color: #0B4F59; outline: 2px solid #0B4F59; outline-offset: 2px; border-radius: 4px; }
</style>
```
