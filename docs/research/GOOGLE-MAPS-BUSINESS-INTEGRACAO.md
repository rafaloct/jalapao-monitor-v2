# Pesquisa: Google Maps/Business para descoberta de estabelecimentos (2026-12-09)

Motivo: lacuna documentada — bares/lojinhas/pousadas pequenos nao existem no OSM nem em dados publicos; estao no Google Maps. Viabilidade de integracao.

## Veredito: INVIAVEL como fonte de dados; VIAVEL como canal de saida

### Restricoes dos Termos de Servico (Google Maps Platform Service Specific Terms, verificado 2026-12-09)

| Clausula | Restricao | Impacto no Jalapao Monitor |
|---|---|---|
| SST 15.2 | Proibido usar conteudo Places com mapa nao-Google | **Fatal** — nosso mapa e Leaflet/OSM |
| SST 15.3 | lat/lon so pode ser cacheado 30 dias, depois DELETAR | **Fatal** — nossa base e permanente |
| ToS 3.2.3(b) | Proibido copiar/salvar nomes, enderecos, reviews de empresas | **Fatal** — era exatamente o uso pretendido |
| ToS 3.2.3(c) | Proibido conteudo derivado — inclusive usar lat/lon do Places em analise ponto-em-poligono | **Fatal** — nossa analise de corredores faria isso |
| SST 15.1 | Places PODE ser usado sem exibir mapa Google | unico alivio, mas nao resolve as demais |

Google Business Profile API: escopo diferente — serve apenas para o PROPRIETARIO gerenciar o proprio estabelecimento. Nao e API de descoberta. Inutil para nosso caso.

### Precos (marco/2025 — novo modelo de free caps, sem mais credito $200)

- Nearby Search Pro: $32/1000 eventos, 5000 gratis/mes
- Text Search Essentials/Pro: faixas similares
- Ou seja: mesmo pagando, o licenciamento proibe o uso — preco e irrelevante

### O que E legitimo e util

1. **Link de saida** — "como chegar" abrindo Google Maps no celular do turista (URL maps.google.com/?q=lat,lon): zero API, zero custo, zero restricao. Resolve navegacao sem integracao nenhuma.
2. **Referencia visual para curadoria humana** — operador consulta o Google Maps manualmente e cadastra no sistema com conhecimento proprio de campo. Cinza para coords em massa; OK para verificacao pontual.
3. **O caminho correto para a lacuna: MAPEAR NO OSM** — os estabelecimentos faltam no OSM porque ninguem os mapeou. O projeto pode (a) levantar em campo com os proprios tablets, (b) contribuir ao OpenStreetMap (dado aberto, beneficio publico, alinhado a pesquisa UFT), (c) colher de volta via Overpass — o mesmo pipeline ja construido no MAP-01. Custo zero, licenca ODbL compativel, efeito permanente.
4. CADASTUR (ja usado no seed tier3) continua sendo a fonte publica oficial nacional.

### Recomendacao arquitetural

- NAO integrar Places API como fonte — violacao de ToS estrutural, nao contornavel.
- Se um dia houver feature "explorar com Google", ela deve ser implementada com Google Maps embeddable nativo (JS API exibindo mapa Google), completamente separada do mapa vetorial OSM — nunca misturando dados.
- Trilha pratica imediata: contribuicao OSM dos empreendimentos de campo + link "como chegar" no ticket/pagina do turista.
