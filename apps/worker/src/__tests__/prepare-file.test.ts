import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_IMAGE_EDGE, prepareBillFile } from "../prepare-file";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(path.resolve(import.meta.dirname, "../../test/fixtures", name)));

const size = async (base64: string) => {
  const meta = await sharp(Buffer.from(base64, "base64")).metadata();
  return { format: meta.format, width: meta.width, height: meta.height };
};

describe("prepareBillFile", () => {
  it("shrinks a large photo to fit 1600 px, as JPEG", async () => {
    const out = await prepareBillFile(fixture("bill-2400x3200.jpg"), "image/jpeg");
    expect(out).toMatchObject({ kind: "image", mediaType: "image/jpeg" });
    if (out.kind !== "image") throw new Error("expected image");
    expect(await size(out.base64)).toEqual({ format: "jpeg", width: 1200, height: MAX_IMAGE_EDGE });
  });

  it("converts an iPhone HEIC photo to JPEG", async () => {
    const out = await prepareBillFile(fixture("bill.heic"), "image/heic");
    if (out.kind !== "image") throw new Error("expected image");
    expect(await size(out.base64)).toEqual({ format: "jpeg", width: 1200, height: 1600 });
  });

  it("never enlarges a small PNG screenshot", async () => {
    const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: "white" } })
      .png()
      .toBuffer();
    const out = await prepareBillFile(new Uint8Array(png), "image/png");
    if (out.kind !== "image") throw new Error("expected image");
    expect(await size(out.base64)).toEqual({ format: "jpeg", width: 400, height: 300 });
  });

  it("passes a PDF through unchanged", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.7 test");
    expect(await prepareBillFile(pdf, "application/pdf")).toEqual({
      kind: "pdf",
      base64: Buffer.from(pdf).toString("base64"),
    });
  });
});
