import type { BillFile } from "@billbuddy/ai";
import type { AllowedMime } from "@billbuddy/core";
import convertHeic from "heic-convert";
import sharp from "sharp";

/** PRD cost rule: resize to 1600 px. Image tokens scale with pixel area, and bill text stays legible. */
export const MAX_IMAGE_EDGE = 1600;

const toBase64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

/**
 * Turn a stored bill into what the model accepts. PDFs go as documents (Claude reads the text
 * layer and the page images). Images are rotated upright from EXIF, shrunk to fit 1600 px and
 * re-encoded as JPEG. HEIC (iPhone photos) isn't accepted by the API or decodable by the prebuilt
 * sharp, so it is converted to JPEG first.
 */
export async function prepareBillFile(bytes: Uint8Array, mime: AllowedMime): Promise<BillFile> {
  if (mime === "application/pdf") return { kind: "pdf", base64: toBase64(bytes) };
  const input =
    mime === "image/heic"
      ? Buffer.from(await convertHeic({ buffer: bytes, format: "JPEG", quality: 0.92 }))
      : Buffer.from(bytes);
  const jpeg = await sharp(input)
    .rotate()
    .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer();
  return { kind: "image", mediaType: "image/jpeg", base64: toBase64(jpeg) };
}
