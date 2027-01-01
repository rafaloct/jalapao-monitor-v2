# Peças de marca e comerciais

Tudo aqui é gerado a partir do símbolo (`hub/public/favicon.svg`), da paleta
(`hub/src/lib/triovia-palette.ts`), da fonte Outfit (`assets/fonts/`, OFL) e
das capturas do produto já publicadas em `/participar`
(`hub/public/captacao/`). Nenhuma foto de terceiro é usada.

| Pasta | Conteúdo | Uso |
|---|---|---|
| `play/` | Arte de destaque 1024 × 500 do app do turista | Subida manual na Play Console pelo mantenedor |
| `comerciais/` | Peças 1080 × 1080 e 1080 × 1920, e dois vídeos sem áudio | Não publicadas; uso externo é decisão do mantenedor |

Também saem do mesmo gerador `hub/public/og-atrativos.png` (imagem de
compartilhamento de `/atrativos`) e `web/icons/icon-*.png` (ícones PNG do app
web do operador).

A procedência de cada arquivo (insumos, autoria, licença, uso e SHA-256) está
em [`assets-manifest.json`](assets-manifest.json), conferida por
`hub/tests/brand-assets.test.ts`.

## Regerar

```bash
node tooling/brand/build-assets.mjs          # grava os PNG
node tooling/brand/build-assets.mjs --check  # só confere
bash tooling/brand/build-videos.sh           # requer ffmpeg
```

Depois de regerar, atualizar os SHA-256 do manifesto.

## O que falta e por quê

- **Seis capturas da Play (1080 × 1920):** o roteiro de
  `docs/product/PLAY_STORE_LISTING.md` exige produção, foto licenciada
  visível e situação real no momento. Não foram feitas: ficam para um dia com
  registro ao vivo, sem editar números.
- **Cor de tema `#9C4A1E`** na TWA e nos layouts do Hub: segue como está. É
  critério de aceite da #268 e a troca de identidade visível é decisão do
  mantenedor.
- As peças comerciais não trazem preço, cliente nem número de uso.
