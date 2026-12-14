# Triagem do catálogo jalapao_serras_2026 (#234, etapa 1)

Gerado por `tooling/catalog/triage_catalog.py`. Não publica nada e não vincula a `places`.

## Funil

- Registros no catálogo de revisão: **80**
- Aba **Atrativos**: **74**
  - com monitoramento ao vivo (seed ativo): **17**
  - sem monitoramento (selo neutro "Catálogo · sem monitoramento ao vivo"): **57**
  - destes, experiência comunitária com publicação bloqueada até aprovação CLPI: **5**
- Categoria pendente (fora das abas até confirmação): **6**
- Aba **Hospedagem & Gastronomia**: **0** no catálogo de revisão. No PocketBase de produção há 66 registros ativos de pousada e restaurante, fora do escopo deste catálogo; a aba fica condicional até haver itens publicáveis.

O funil `80 → 47 → 37` citado na #234 não tem fonte no repositório e não é reproduzido aqui.

## Vitrine pública `/atrativos` (37 itens)

A vitrine lista registros ativos de `fervedouro`, `cachoeira`, `praia_fluvial`, `atrativo_cultural`, `fazenda` e `chacaras` que passam em `isPublicAttraction` (governança CLPI). Em produção são 42 registros ativos desses tipos; 5 ficam de fora por aprovação CLPI pendente (Memorial Quilombo Mumbuca — Capim Dourado, Fervedouro e Prainha Mumbuca, Povoado do Prata, Comunidade Quilombola Rio Novo, Prainha do Rio Novo). Pousadas e restaurantes ficam fora por tipo.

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
