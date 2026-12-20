# Play — checklist de teste fechado e testadores (#268)

- **Decisão:** Rafael aprovou em 2026-12-19 15:33 as recomendações PLAY-1 a
  PLAY-5 e autorizou envio da faixa fechada em 2026-12-19/20.
- **Estado verificado em 2026-12-20:** versão **1.0.3/10003 aprovada e
  publicada** na faixa fechada Alpha (Brasil, 100% dos testadores);
  declarações/capturas revisadas; listas selecionadas somam 6 usuários
  (1 + 5), opt-in efetivo ainda abaixo dos 12 exigidos. Relógio de
  14 dias para produção só começa com ≥12 opt-ins contínuos. Meta de
  captação segue 15–18 testadores reais. Links de participação:
  https://play.google.com/apps/testing/org.triovia.jalapao.atrativos

## Decisões aprovadas

| Item | Decisão |
|---|---|
| PLAY-1 faixas | Abrir teste fechado já, se a conta estiver sujeita à regra de 12 testadores/14 dias; confirmar sujeição no Console. Lista alvo de 15–18 testadores reais, sem testador comprado/fake. |
| PLAY-2 escopo v1 | Só `/atrativos` (+ contribuições de foto se já ligadas em produção e declaradas). `/fila` e `/conta` fora da v1. |
| PLAY-3 questionários | Verificar logs/IP reais e retenção antes de (re)enviar; responsável declarado TrioVia; prazo de log sugerido 30 dias, a confirmar na infraestrutura. |
| PLAY-4 assetlinks/aparelho | Rodada de verificação datada com evidência antes/junto da abertura do teste fechado. |
| PLAY-5 ficha | Ficha aprovada como rascunhada; contato `adm@triovia.org`; capturas após PLAY-4; arte de destaque A/B `[PREENCHER]`. |

## Checklist do mantenedor no Play Console

- [x] Confirmar tipo de conta e se vale a exigência de 12 testadores
      inscritos continuamente por pelo menos 14 dias para pedir produção.
- [x] Confirmar estado ao vivo das faixas: interno, fechado, aberto, produção.
- [x] Criar faixa de teste fechado e subir a build v1 só `/atrativos` (1.0.3/10003 aprovada/publicada Alpha em 2026-12-20).
- [ ] Recrutar 15–18 testadores reais com Android (equipe TrioVia,
      guias/agências parceiras, monitores, conhecidos); registrar convites
      fora do repo, sem e-mails pessoais em documento público.
- [ ] Instruir cada testador: aceitar convite, instalar, permanecer inscrito
      14 dias corridos e usar o app de verdade; desistência abaixo de 12
      reinicia o risco do relógio.
- [ ] Acompanhar contagem de testadores inscritos durante os 14 dias e
      repor desistências com margem.
- [ ] Verificar logs/IP do servidor (Traefik/Dokploy): existência, local,
      rotação/retenção e finalidade; alinhar `/privacidade` e formulário de
      Segurança de dados antes de enviar.
- [x] Conferir questionários: Segurança de dados, classificação IARC,
      público-alvo, anúncios = não, compras = não, responsável TrioVia
      (ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA, CNPJ
      70.750.195/0001-72), contato `adm@triovia.org`.
- [ ] Rodada PLAY-4: assetlinks ao vivo 200/JSON/sem redirect, ferramenta
      oficial de Digital Asset Links listando `org.triovia.jalapao.atrativos`,
      instalar build de teste e confirmar sem barra de endereço, aparelho
      com/sem Chrome atualizado, link do Maps abrindo fora da TWA,
      `targetSdkVersion` vigente e AAB com chave fora do repo.
- [x] Capturas da ficha após PLAY-4, sem rosto/nome/pagamento/URL de admin e
      só com foto licenciada com crédito; escolher arte de destaque A/B.
- [ ] Só depois dos 14 dias e da ficha/questionários coerentes: pedir acesso
      à produção no Console (ato de Rafael).

## Evidência para fechar a #268

Faixa ativa/publicada, assetlinks sem barra no tablet B e questionários
coerentes já têm evidência datada (2026-12-19/20). **#268 não fecha ainda:**
faltam ≥12 opt-ins contínuos por 14 dias para pedir produção e prova de
modo avião presencial/USB. Preparação documental, sozinha, não fecha.
