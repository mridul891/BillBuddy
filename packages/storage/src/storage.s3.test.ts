import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStorage } from ".";
import { testStorageConfig } from "../test/s3-env";

// Runs against the real local S3 (SeaweedFS), because the guarantees here are the store's, not ours.
const storage = createStorage(testStorageConfig());
const key = `test/${crypto.randomUUID()}`;
const body = new TextEncoder().encode("%PDF-1.7 test bill");

const put = (url: string, data: Uint8Array<ArrayBuffer>, contentType: string) =>
  fetch(url, { method: "PUT", body: data, headers: { "Content-Type": contentType } });

describe("storage against S3", () => {
  beforeAll(() => storage.ensureBucket());
  afterAll(async () => {
    await storage.delete(key);
    storage.destroy();
  });

  it("head returns null for a missing object", async () => {
    expect(await storage.head(`missing/${crypto.randomUUID()}`)).toBeNull();
  });

  it("a presigned PUT rejects a different size than was signed", async () => {
    const url = await storage.presignPut(key, {
      contentType: "application/pdf",
      bytes: body.length,
    });
    const res = await put(url, new Uint8Array([...body, 0x20]), "application/pdf");
    expect(res.ok).toBe(false);
    expect(await storage.head(key)).toBeNull();
  });

  it("a presigned PUT rejects a different content type than was signed", async () => {
    const url = await storage.presignPut(key, {
      contentType: "application/pdf",
      bytes: body.length,
    });
    const res = await put(url, body, "image/png");
    expect(res.ok).toBe(false);
  });

  it("a presigned PUT with the signed size and type stores the object", async () => {
    const url = await storage.presignPut(key, {
      contentType: "application/pdf",
      bytes: body.length,
    });
    const res = await put(url, body, "application/pdf");
    expect(res.status).toBe(200);
    expect(await storage.head(key)).toEqual({ bytes: body.length, contentType: "application/pdf" });
    expect(await storage.getBytes(key)).toEqual(body);
    expect(await storage.getBytes(key, { first: 4 })).toEqual(body.subarray(0, 4));
  });

  it("a presigned GET returns the bytes", async () => {
    const res = await fetch(await storage.presignGet(key, { downloadName: 'a "bill".pdf' }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="a _bill_.pdf"');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(body);
  });
});
