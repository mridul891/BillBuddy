import { describe, expect, it } from "vitest";
import {
  ALLOWED_MIME,
  MAX_UPLOAD_BYTES,
  fileObjectKey,
  monthRange,
  monthSchema,
  matchesDeclaredMime,
  sniffMime,
  uploadRequestSchema,
} from "./uploads";

const bytes = (...b: number[]) => new Uint8Array(b);
const ascii = (s: string) => new TextEncoder().encode(s);
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
// ISO-BMFF header: 4-byte box size, "ftyp", 4-byte major brand.
const ftyp = (brand: string) =>
  concat(bytes(0, 0, 0, 24), ascii("ftyp"), ascii(brand), bytes(0, 0, 0, 0));

describe("sniffMime", () => {
  it("detects JPEG", () => {
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe("image/jpeg");
  });
  it("detects PNG", () => {
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("image/png");
  });
  it("detects PDF", () => {
    expect(sniffMime(ascii("%PDF-1.7\n"))).toBe("application/pdf");
  });
  it.each(["heic", "heix", "hevc", "hevx", "mif1", "msf1"])("detects HEIC brand %s", (brand) => {
    expect(sniffMime(ftyp(brand))).toBe("image/heic");
  });
  it("rejects other ISO-BMFF files such as MP4", () => {
    expect(sniffMime(ftyp("isom"))).toBeNull();
  });
  it("rejects a GIF, an executable and text", () => {
    expect(sniffMime(ascii("GIF89a"))).toBeNull();
    expect(sniffMime(bytes(0x4d, 0x5a, 0x90, 0))).toBeNull();
    expect(sniffMime(ascii("hello, world"))).toBeNull();
  });
  it("rejects input too short to identify", () => {
    expect(sniffMime(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffMime(new Uint8Array())).toBeNull();
  });
});

describe("matchesDeclaredMime", () => {
  it("accepts the bytes matching the declared type", () => {
    expect(matchesDeclaredMime(ascii("%PDF-1.4"), "application/pdf")).toBe(true);
  });
  it("rejects a renamed file whose bytes are another allowed type", () => {
    expect(matchesDeclaredMime(ascii("%PDF-1.4"), "image/jpeg")).toBe(false);
  });
});

describe("uploadRequestSchema", () => {
  const valid = {
    name: "bill.jpg",
    mime: "image/jpeg",
    bytes: 245_000,
    sha256: "a".repeat(64),
  };
  it("accepts a valid request", () => {
    expect(uploadRequestSchema.parse(valid)).toEqual(valid);
  });
  it("allows exactly 10 MB and rejects one byte more", () => {
    expect(uploadRequestSchema.safeParse({ ...valid, bytes: MAX_UPLOAD_BYTES }).success).toBe(true);
    expect(uploadRequestSchema.safeParse({ ...valid, bytes: MAX_UPLOAD_BYTES + 1 }).success).toBe(
      false,
    );
  });
  it("rejects empty files, other types and bad hashes", () => {
    expect(uploadRequestSchema.safeParse({ ...valid, bytes: 0 }).success).toBe(false);
    expect(uploadRequestSchema.safeParse({ ...valid, mime: "image/gif" }).success).toBe(false);
    expect(uploadRequestSchema.safeParse({ ...valid, sha256: "xyz" }).success).toBe(false);
    expect(uploadRequestSchema.safeParse({ ...valid, sha256: "A".repeat(64) }).success).toBe(false);
  });
  it("lists the four allowed types", () => {
    expect([...ALLOWED_MIME].sort()).toEqual(
      ["application/pdf", "image/heic", "image/jpeg", "image/png"].sort(),
    );
  });
});

describe("fileObjectKey", () => {
  it("is scoped by workspace and carries no file name", () => {
    expect(fileObjectKey("w1", "f1")).toBe("ws/w1/files/f1");
  });
});

describe("months", () => {
  it("accepts YYYY-MM and rejects anything else", () => {
    expect(monthSchema.safeParse("2026-12").success).toBe(true);
    for (const bad of ["2026-13", "2026-00", "2026-1", "26-12", "2026-12-01"]) {
      expect(monthSchema.safeParse(bad).success).toBe(false);
    }
  });
  it("gives a half-open UTC range that rolls over the year", () => {
    expect(monthRange("2026-12")).toEqual({
      start: new Date("2026-12-01T00:00:00Z"),
      end: new Date("2027-01-01T00:00:00Z"),
    });
  });
});
