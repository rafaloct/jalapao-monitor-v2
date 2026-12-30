# Export de pesquisa: gerador + verificador de pacote (#11)

Verificação pelo receptor do pacote definido em
[`docs/contracts/research-export.md`](../../docs/contracts/research-export.md),
com as classificações de
[`docs/contracts/data-dictionary.md`](../../docs/contracts/data-dictionary.md).
Python puro (somente stdlib), sem rede e sem dados reais.

## Uso

```bash
python3 tooling/research_export/generate_export.py --spec spec.json --output <pacote>
python3 tooling/research_export/verify_export.py <pacote> [--json]
python3 -m unittest discover -s tooling/research_export -v
```

Prova sintética ponta a ponta versionada (`examples/synthetic/`,
100% sintética, sem dado real): gerar da spec, verificar diretório e
`.zip`, e bloquear CSV adulterado — `test_e2e_synthetic.py`, ponte de
CI `api/tests/test_research_export_e2e_ci.py`. O `k_min_applied` da
fixture é só o limiar declarado da prova
(`candidate_pending_D1`, aviso no verificador), nunca o definitivo.

## Gerador determinístico (`generate_export.py`)

Produz o pacote §5 (`manifest.json` + `README.txt` +
`data/<visão>.csv`) a partir de visões **já agregadas/minimizadas**
em CSV/JSON descritas por uma spec JSON (`export_id`, `generated_at`,
`request`, `scope`, `transform`, `lineage`, `inputs[]` com
`view`/`view_version`/`path` — formato completo no docstring).
Mesmos insumos -> mesmos bytes: linhas ordenadas, colunas de JSON
ordenadas, manifesto com chaves ordenadas, hashes/`dataset_hash` do
§7; o gerador não lê relógio nem sorteia id. Recusa sem pacote
parcial (montagem temporária conferida pelo verificador antes de
virar saída): coluna `suprimir`/`pii`/`admin` ou pseudônimo em
`aggregate`, padrão de PII em célula, `k_min` ausente/inválido,
célula abaixo do `k_min` declarado, qualidade
`failing`/`insufficient`/sem relatório, visão vazia e saída
existente não-vazia. Não agrega dado bruto nem decide o `k_min`
definitivo (D1): quem chama entrega a visão minimizada e declara o
limiar aplicado. Testes em `test_generate_export.py`, ponte de CI
`api/tests/test_research_export_generator_ci.py`.

`<pacote>` é o diretório do export (ou o `.zip`, ou o `manifest.json`).
Saída `0` = íntegro e consumível; `1` = achados bloqueantes com código
estável (ex.: `HASH_MISMATCH`, `QUALITY_FAILING`, `K_MIN_MISSING`);
avisos não bloqueiam.

## Testes no CI

As suites (`test_verify_export.py` + `test_generate_export.py`) rodam no CI pelo job
`ci/api`, através da ponte `api/tests/test_research_export_ci.py`: ela
carrega esta suite unittest via importlib e expõe cada caso como teste
pytest parametrizado, sem duplicar os testes. É a rota sem tocar em
`.github/workflows` — o job `ci/docs-integrity` descobre somente
`tooling/ci/test_feature_guard.py` (padrão fixo), então um arquivo novo
em `tooling/ci/` não seria coletado. Se esta suite sumir ou ficar
vazia, a coleta da ponte falha em vez de passar em silêncio. Local,
tanto faz rodar o `unittest discover` acima ou
`python -m pytest -q tests/test_research_export_ci.py` dentro de
`api/`.

## O que é conferido

- **Manifesto presente** na raiz + `README.txt` + somente
  `data/<visão>.csv` listados em `files[]` (layout §5); arquivo solto,
  não listado, symlink ou entrada insegura de zip bloqueia.
- **Hashes** (§7): `files[].sha256`/`bytes`/`rows` contra os bytes reais
  e `dataset_hash` recomputado no formato `sha256sum`.
- **Versões** SemVer e coerentes: `spec_version`, `dict_version`
  (`transform` × `lineage`), `view_version` por arquivo ×
  `lineage.view_versions`, `schema_versions` e a `spec_version` do
  relatório de qualidade.
- **Minimização** (dicionário §7.1, caso N4): nenhuma coluna
  `suprimir`/`pii`/`admin` nos CSVs nem chave equivalente no manifesto;
  nenhum pseudônimo em `grain=aggregate`; sal/mapa de pseudonimização
  nunca no pacote (§9); padrões determinísticos de PII em célula
  (e-mail/CPF/telefone formatado) bloqueiam sem ecoar o valor.
- **Qualidade** (§10): `overall` ou `summary.overall` em `failing` ou
  `insufficient` — em qualquer `report_ref` ou `summary` ecoado —
  bloqueia o consumo; `attention` passa com aviso e exige
  `gate_result=pass_with_warnings`; sem relatório, bloqueia.
- **`k_min` declarado obrigatório, limiar nunca inventado**:
  `transform.k_min_applied` + `k_min_source` são exigidos, mas o
  candidato `k_min >= 5` é lacuna D1 — nenhum mínimo é assumido como
  aprovado. `candidate_pending_D1` gera aviso; uma coluna declarada
  `cell_count` é conferida contra o `k_min` do próprio manifesto.
- Escopo/papel/restrições: papel com `E` de pesquisa (§4), período
  civil BRT convertido a UTC (§1 regra 5), `restrictions` completas,
  janela vazia bloqueia (§11).

## Limites

O verificador confere o pacote entregue; não reproduz a geração (sal e
série ficam na origem, §7 regra 5), não decide o `k_min` definitivo
(D1) e não certifica o dado — declara a evidência do manifesto para o
consumidor (ex.: gate 12.1) decidir. A ordem das chaves do
`manifest.json` não é exigida: o §5 pede chaves ordenadas, mas o
exemplo do §15 não as ordena, então o verificador não bloqueia por isso.
