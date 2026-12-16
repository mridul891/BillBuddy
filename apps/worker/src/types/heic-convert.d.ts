declare module "heic-convert" {
  type Options = { buffer: ArrayBufferLike | Uint8Array; format: "JPEG" | "PNG"; quality?: number };
  /** Decodes the first image of a HEIC/HEIF file (pure JS/wasm libheif) and re-encodes it. */
  export default function convert(options: Options): Promise<ArrayBuffer>;
}
