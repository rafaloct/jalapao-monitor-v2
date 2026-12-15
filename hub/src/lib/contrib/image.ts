/**
 * Processamento de imagem do pipeline de contribuições (só servidor).
 * Re-codifica (sem EXIF/XMP/GPS), corrige rotação, limita o tamanho,
 * calcula o dHash e desfoca regiões (rostos).
 */
import sharp from 'sharp';
import { MAX_SIDE_PX, MIN_SIDE_PX, dhashFromGray9x8, type Box } from './rules';

export interface PreparedImage {
  jpeg: Buffer;
  width: number;
  height: number;
}

/** null = não é imagem legível ou é pequena demais. */
export async function prepareImage(input: Uint8Array): Promise<PreparedImage | null> {
  try {
    const meta = await sharp(input, { failOn: 'error', limitInputPixels: 80_000_000 }).metadata();
    if (!meta.width || !meta.height || !meta.format || !['jpeg', 'png', 'webp', 'heif', 'avif'].includes(meta.format)) {
      return null;
    }
    // rotate() aplica a orientação do EXIF; a saída não leva metadado nenhum.
    const { data, info } = await sharp(input, { limitInputPixels: 80_000_000 })
      .rotate()
      .resize({ width: MAX_SIDE_PX, height: MAX_SIDE_PX, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    if (Math.min(info.width, info.height) < MIN_SIDE_PX) return null;
    return { jpeg: data, width: info.width, height: info.height };
  } catch {
    return null;
  }
}

export async function dhash(jpeg: Buffer): Promise<string> {
  const raw = await sharp(jpeg).grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  return dhashFromGray9x8(raw);
}

/** Pixeliza e desfoca cada caixa (irreversível na imagem gravada). */
export async function blurBoxes(jpeg: Buffer, boxes: readonly Box[]): Promise<Buffer> {
  if (boxes.length === 0) return jpeg;
  const overlays = await Promise.all(
    boxes.map(async (b) => {
      const small = Math.max(4, Math.round(Math.max(b.w, b.h) / 12));
      const piece = await sharp(jpeg)
        .extract({ left: b.x, top: b.y, width: b.w, height: b.h })
        .resize(small, small, { fit: 'fill' })
        .resize(b.w, b.h, { fit: 'fill', kernel: 'nearest' })
        .blur(Math.max(2, Math.round(Math.max(b.w, b.h) / 20)))
        .toBuffer();
      return { input: piece, left: b.x, top: b.y };
    }),
  );
  return sharp(jpeg).composite(overlays).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}
