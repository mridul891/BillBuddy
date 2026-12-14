import { z } from "zod";

/** Largest bill file we accept (F2): 10 MB. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/heic", "application/pdf"] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

/** Bytes the worker reads from the start of an object to sniff its type. */
export const SNIFF_BYTES = 32;

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1"]);

const startsWith = (buf: Uint8Array, sig: readonly number[], offset = 0) =>
  buf.length >= offset + sig.length && sig.every((b, i) => buf[offset + i] === b);

const ascii = (buf: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...buf.subarray(from, to));

/**
 * Identify a file by its magic bytes, never by its name or declared type.
 * Returns null for anything outside the allowlist.
 */
export function sniffMime(head: Uint8Array): AllowedMime | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // "%PDF-"
  if (head.length >= 12 && ascii(head, 4, 8) === "ftyp" && HEIC_BRANDS.has(ascii(head, 8, 12))) {
    return "image/heic";
  }
  return null;
}

export const matchesDeclaredMime = (head: Uint8Array, declared: AllowedMime) =>
  sniffMime(head) === declared;

export const sha256HexSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "sha256 must be 64 lowercase hex");

/** Body of POST /api/uploads/sign. The name is shown to the user only, never used in keys. */
export const uploadRequestSchema = z.object({
  name: z.string().trim().min(1).max(255),
  mime: z.enum(ALLOWED_MIME),
  bytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  sha256: sha256HexSchema,
});
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

/** Object key for an uploaded bill. Contains ids only: no file names, no bill data. */
export const fileObjectKey = (workspaceId: string, fileId: string) =>
  `ws/${workspaceId}/files/${fileId}`;

/** Object key for a generated month zip. */
export const downloadObjectKey = (workspaceId: string, jobId: string) =>
  `ws/${workspaceId}/downloads/${jobId}.zip`;

/** A calendar month, "2026-12". */
export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must look like 2026-12");

/** Body of POST /api/downloads: zip every original bill uploaded in a month. */
export const downloadRequestSchema = z.object({ month: monthSchema });

/** [start, end) of a month in UTC, for filtering by upload time. */
export function monthRange(month: string): { start: Date; end: Date } {
  const [y, m] = monthSchema.parse(month).split("-").map(Number) as [number, number];
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}
