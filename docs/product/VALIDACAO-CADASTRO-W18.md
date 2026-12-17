# Validação de campo — Conflitos de município e tipo (`W18`)

- **Origem:** [Revisão UX 2026-12](./REVISAO-UX-2026-12.md) (achado **W18**) e [Issue #215](https://github.com/rafaloct/jalapao-monitor-v2/issues/215).
- **Objetivo:** listar, de forma objetiva para conferência pela equipe de campo, os conflitos observados entre o cadastro em `places`, o mapeamento geográfico (`hub/src/data/place-municipio.json`), os textos editoriais (`hub/src/data/place-copy.json`), o catálogo seed (`data/catalog/atrativos_jalapao_seed_v1.json`) e o catálogo editorial de 80 atrativos (`data/catalog/jalapao_serras_2026/catalog_review_v1.json`).
- **Escopo:** lista de validação apenas. **Nenhuma alteração foi feita em `places`, nos catálogos ou na produção.**

---

## 1. Conflitos de município (confirmar localização oficial com a equipe de campo)

Inclui os 4 casos apontados no achado **W18** e os 2 conflitos adicionais sinalizados por `confianca = "conflito"` em [`hub/src/data/place-municipio.json`](../../hub/src/data/place-municipio.json):

| Atrativo (`place_id`) | Município em `place-municipio.json` | Conflito observado (texto editorial / OSM / Google / catálogo #66) | Seed (`atrativos_jalapao_seed_v1.json`) | Catálogo 80 (`catalog_review_v1.json`) | Decisão de campo |
|---|---|---|---|---|---|
| **Cachoeira da Jalapinha** (`exynsee33v7ghxu`) | `São Félix do Tocantins` | `place-copy.json` registra divergência: pacote de mídia cita São Félix do Tocantins vs verificação IBGE indicando Mateiros | `São Félix do Tocantins` | Não listado separadamente no recorte 80 | `[ ] Mateiros` / `[ ] São Félix` |
| **Cachoeira Buritis** (`o4ogm29gi082dhg`) | `Ponte Alta do Tocantins` | `place-copy.json` traz nota de revisão: pacote de mídia diz *"em Mateiros"*, mas o ponto IBGE cai em Ponte Alta do Tocantins | `Mateiros` | Não listado no recorte 80 | `[ ] Ponte Alta` / `[ ] Mateiros` |
| **Poço Azul** (`rlyi5axc5i5u9ds`) | `Novo Acordo` | `place-copy.json` traz nota de revisão: subtítulo do pacote de mídia cita *"no coração de Mateiros"*, mas a malha IBGE aponta Novo Acordo | `Novo Acordo` | Não listado no recorte 80 | `[ ] Novo Acordo` / `[ ] Mateiros` |
| **Fervedouro do Alecrim** (`uj9www95lzyld58`) | `Mateiros` (`confianca: conflito`) | Malha IBGE coloca o ponto em Mateiros, mas endereço Google e pacote de mídia citam São Félix do Tocantins (*"a poucos minutos de São Félix"*, divisa) | `São Félix do Tocantins` | `fervedouro-alecrim`: `São Félix do Tocantins` (`herdado_catalogo_anterior`) | `[ ] Mateiros` / `[ ] São Félix` |
| **Morro do Jacurutu** (`0wrsngp12v6wwrv`) | `Mateiros` (`confianca: conflito`) | Cadastro em Mateiros; OpenStreetMap localiza o lugarejo Jacurutu em Ponte Alta do Tocantins | Não consta no seed | Não consta no recorte 80 | `[ ] Mateiros` / `[ ] Ponte Alta` |
| **Cerrado Beach** (`k1c6tlo8a5p05jd`) | `Rio Sono` (`confianca: conflito`) | Ponto Google cai em Rio Sono pela malha IBGE, mas endereço Google informa Novo Acordo (divisa) | Não consta no seed | Não consta no recorte 80 | `[ ] Rio Sono` / `[ ] Novo Acordo` |

*(Observação adicional já encaminhada em outra frente: `Fervedouro Beija-Flor` possui duplicidade `et41yrm3g2n10bb` × `ihqus0vqfwipj73` em Mateiros — decisão de consolidação registrada na #215).*

---

## 2. Conflitos de categoria / tipo de atrativo (avaliar novo tipo `paisagem_natural`)

Na revisão **W18**, formações geológicas, serras, dunas e cânions estão agrupados em `atrativo_cultural` ou `cachoeira` porque o enum atual de `places.type` não possui categoria específica para paisagem/formação natural:

| Atrativo (`place_id`) | Tipo atual em `places` / seed | Categoria no catálogo 80 (`catalog_review_v1.json`) | Proposta da revisão W18 | Decisão de campo / produto |
|---|---|---|---|---|
| **Dunas do Jalapão** (`8ueo8cvlgayz5x4`) | `atrativo_cultural` | `dunas-jalapao`: `Dunas` | Reclassificar para `paisagem_natural` (ou equivalente aprovado) | `[ ] Aprovar novo tipo` / `[ ] Manter` |
| **Serra da Catedral** (`m2nekjpeeiaipbw`) | `atrativo_cultural` | `serra-catedral`: `Serra/mirante` | Reclassificar para `paisagem_natural` | `[ ] Aprovar novo tipo` / `[ ] Manter` |
| **Serra do Espírito Santo** (`rs09rjb3k1ftpb7`) | `atrativo_cultural` | `serra-espirito-santo`: `Serra/mirante` | Reclassificar para `paisagem_natural` | `[ ] Aprovar novo tipo` / `[ ] Manter` |
| **Pedra Furada** (`umy9luqg6s4ujid`) | `atrativo_cultural` | `pedra-furada`: `Formação rochosa` (há também `morro-da-pedra-furada`) | Reclassificar para `paisagem_natural` | `[ ] Aprovar novo tipo` / `[ ] Manter` |
| **Cânion Suçuapara** (`5kmy7ikf5sl8id3`) | `cachoeira` | `canion-sussuapara`: `Cânion` | Avaliar se segue como `cachoeira` (tem queda no fim) ou `paisagem_natural` | `[ ] Manter cachoeira` / `[ ] Mudar para paisagem_natural` |

### Lembrete de impacto técnico antes de criar novo `type`

Se a equipe aprovar um novo tipo (ex.: `paisagem_natural`), será necessário atualizar em conjunto (em tarefa própria após confirmação):
1. Migration no PocketBase (`places.type` select values);
2. `hub/src/lib/types.ts` (`PLACE_TYPE_CONFIG`), `hub/src/lib/public-attraction-types.ts`, `hub/src/lib/territory-totals.ts` (`isAttraction`) e `hub/src/lib/atrativos-i18n.ts`;
3. `lib/models/place.dart` (`Place.flowOf` → `PlaceFlow.counter`) e `lib/theme/place_type_style.dart` no app Flutter.
