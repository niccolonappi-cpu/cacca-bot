import sharp from "sharp";

/** Shrinks the photo before sending it to the API: fewer tokens, same judgement. */
export async function prepareForJudge(buf: Buffer): Promise<Buffer> {
  return sharp(buf).rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
}

const N = 16; // 16x16 = 256 bits: toilet photos all look alike, a coarser hash confuses them

/**
 * Difference hash of the central half of the photo: survives recompression and resizing.
 * Only the centre, where the subject is: on the whole photo, two photos of the same toilet would look identical.
 */
export async function dHash(buf: Buffer): Promise<string> {
  const img = sharp(buf).rotate();
  const { width = 0, height = 0 } = await sharp(await img.toBuffer()).metadata();
  const crop = { left: Math.round(width / 4), top: Math.round(height / 4), width: Math.round(width / 2), height: Math.round(height / 2) };
  const px = await img.extract(crop).grayscale().resize(N + 1, N, { fit: "fill" }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      bits = (bits << 1n) | (px[y * (N + 1) + x] > px[y * (N + 1) + x + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart((N * N) / 4, "0");
}

export function hamming(a: string, b: string): number {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}
