import { PassThrough } from "node:stream";
import { once } from "node:events";
import { downloadObjectKey, monthRange, type AllowedMime } from "@billbuddy/core";
import { files } from "@billbuddy/db";
import { payloadSchemas, QUEUES, type Payload } from "@billbuddy/queue";
import type { Job } from "bullmq";
import { Zip, ZipPassThrough } from "fflate";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import type { Deps } from "../deps";
import { tracked } from "../tracking";

type BuildDownloadJob = Payload<typeof QUEUES.buildDownload>;

const EXT: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

/** Name inside the zip: a running number (keeps names unique) plus a cleaned-up original name. */
export function entryName(
  index: number,
  file: { id: string; mime: string; originalName: string | null },
) {
  const ext = EXT[file.mime as AllowedMime] ?? "bin";
  const base = (file.originalName ?? file.id)
    .replace(/\.[^.]*$/, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(0, 80);
  return `${String(index + 1).padStart(3, "0")}-${base || file.id}.${ext}`;
}

/**
 * Zip every verified original uploaded in a month and store it next to the bills.
 * The zip is streamed: one file in memory at a time, written as a multipart upload,
 * so a month of 200 bills doesn't need 2 GB of RAM. Entries are stored, not compressed
 * (JPG, HEIC and PDF are already compressed). A retry simply rebuilds and overwrites the same key.
 */
export function createBuildDownload(deps: Deps) {
  const { db, storage } = deps;

  async function run(job: Job<BuildDownloadJob>) {
    const { workspaceId, month, jobRowId } = payloadSchemas[QUEUES.buildDownload].parse(job.data);
    const { start, end } = monthRange(month);
    const rows = await db
      .select({
        id: files.id,
        r2Key: files.r2Key,
        mime: files.mime,
        originalName: files.originalName,
      })
      .from(files)
      .where(
        and(
          eq(files.workspaceId, workspaceId),
          eq(files.status, "verified"),
          gte(files.createdAt, start),
          lt(files.createdAt, end),
        ),
      )
      .orderBy(asc(files.createdAt));
    if (rows.length === 0) return { count: 0 };

    const key = downloadObjectKey(workspaceId, jobRowId);
    const out = new PassThrough();
    const upload = storage.uploadStream(key, out, "application/zip");

    let zipError: Error | null = null;
    const zip = new Zip((err, chunk, final) => {
      if (err) {
        zipError = err;
        out.destroy(err);
        return;
      }
      out.write(chunk);
      if (final) out.end();
    });

    try {
      for (const [i, file] of rows.entries()) {
        const bytes = await storage.getBytes(file.r2Key);
        const entry = new ZipPassThrough(entryName(i, file));
        zip.add(entry);
        entry.push(bytes, true);
        // Backpressure: wait for the uploader to catch up before reading the next file.
        if (out.writableLength > out.writableHighWaterMark) await once(out, "drain");
        await job.updateProgress(Math.round(((i + 1) / rows.length) * 100));
      }
      zip.end();
    } catch (err) {
      out.destroy(err as Error);
      await upload.catch(() => undefined);
      throw err;
    }
    await upload;
    if (zipError) throw zipError;
    return { key, count: rows.length };
  }

  return tracked<BuildDownloadJob, { key?: string; count: number }>(deps, run);
}
