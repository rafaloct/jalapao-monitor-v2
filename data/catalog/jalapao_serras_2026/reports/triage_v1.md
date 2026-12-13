# Triagem do catálogo jalapao_serras_2026 (#234, etapa 1)

Gerado por `tooling/catalog/triage_catalog.py`. Não publica nada e não vincula a `places`.

## Funil

- Registros no catálogo de revisão: **80**
- Atrativos naturais (aba 1): **69**
  - com monitoramento ao vivo (seed ativo): **17**
  - sem monitoramento (catálogo sem cobertura do telão): **52**
- Experiência comunitária (fora das duas abas, decisão pendente): **5**
- Categoria pendente de confirmação: **6**
- Hospedagem e gastronomia (aba 2): **0** — o catálogo de revisão não tem essa categoria; ela está no seed operacional (pousadas e restaurantes).

O funil `80 → 47 → 37` citado na #234 não tem fonte no repositório e não é reproduzido aqui.

## Conflitos W18 (tipo no seed × natureza no catálogo)

| Nome | Município (seed) | Categoria no catálogo | Caso |
|---|---|---|---|
| Pedra Furada | Ponte Alta do Tocantins | Formação rochosa | seed `atrativo_cultural` para feição natural |
| Dunas do Jalapão | Mateiros | Dunas | seed `atrativo_cultural` para feição natural |
| Serra do Espírito Santo | Mateiros | Serra/mirante | seed `atrativo_cultural` para feição natural |
| Morro do Sereno | Mateiros | Formação rochosa / mirante | seed `atrativo_cultural` para feição natural |
| Serra da Catedral | São Félix do Tocantins | Serra/mirante | seed `atrativo_cultural` para feição natural |

## Homônimos e aliases a revisar

- Nomes do catálogo com risco de colisão: Cachoeira da Pedra Furada, Cachoeira do Formiga, Fervedouro Buritizinho, Morro da Pedra Furada, Pedra Furada.
- Nomes do seed relacionados sem par no catálogo: Cachoeira Buritis, Fervedouro do Buritizinho, Fervedouro dos Buritis, Pousada Buritis Do Jalapao, Pousada Formiga Ecolodge, Pousada Recanto Dos Buritis, Poço Azul, Praia do Alecrim.

## Limites

- `verification_status` é o `cadastre_status` do registro original; coordenadas, Place IDs e fotos não foram copiados.
- O vínculo de monitoramento é por nome normalizado. Variantes como `Fervedouro Buritizinho` × `Fervedouro do Buritizinho` ficam sem vínculo até revisão humana.
