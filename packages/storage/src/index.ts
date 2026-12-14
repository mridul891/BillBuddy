import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Readable } from "node:stream";

/**
 * Object storage behind one small interface. Cloudflare R2 in production, SeaweedFS locally:
 * both speak the S3 API, so only the endpoint and keys differ (D11).
 * Config is passed in, never read from env here, so each app decides where it comes from.
 */
export type StorageConfig = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

/** Signed URLs live 5 minutes (PRD security section). */
export const SIGNED_URL_TTL_SECONDS = 5 * 60;

export type ObjectHead = { bytes: number; contentType: string | undefined };

export function createStorage(config: StorageConfig) {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // R2 and SeaweedFS both accept path-style URLs; virtual-host style needs DNS per bucket locally.
    forcePathStyle: true,
    // SDK v3 adds CRC32 checksums to every request by default, which R2 and SeaweedFS
    // don't fully support (and a presigned browser PUT can't compute). Only send them when required.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const Bucket = config.bucket;

  return {
    bucket: Bucket,

    /**
     * URL the browser PUTs the file to. Content-Type and Content-Length are signed, so the
     * upload is rejected by the store itself if the browser sends a different type or size
     * than the one we validated. The worker still re-checks bytes and hash afterwards.
     */
    presignPut(key: string, opts: { contentType: string; bytes: number }) {
      return getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket,
          Key: key,
          ContentType: opts.contentType,
          ContentLength: opts.bytes,
        }),
        {
          expiresIn: SIGNED_URL_TTL_SECONDS,
          signableHeaders: new Set(["content-type", "content-length"]),
        },
      );
    },

    /** Short-lived read link. `downloadName` makes the browser save it under that name. */
    presignGet(key: string, opts: { downloadName?: string } = {}) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: opts.downloadName
            ? `attachment; filename="${opts.downloadName.replace(/["\\\r\n]/g, "_")}"`
            : undefined,
        }),
        { expiresIn: SIGNED_URL_TTL_SECONDS },
      );
    },

    /** Size and type of an object, or null if it doesn't exist. */
    async head(key: string): Promise<ObjectHead | null> {
      try {
        const res = await client.send(new HeadObjectCommand({ Bucket, Key: key }));
        return { bytes: res.ContentLength ?? 0, contentType: res.ContentType };
      } catch (err) {
        if (isNotFound(err)) return null;
        throw err;
      }
    },

    /** Whole object as bytes. Bills are capped at 10 MB, so buffering is fine. */
    async getBytes(key: string, range?: { first: number }): Promise<Uint8Array> {
      const res = await client.send(
        new GetObjectCommand({
          Bucket,
          Key: key,
          Range: range ? `bytes=0-${range.first - 1}` : undefined,
        }),
      );
      if (!res.Body) throw new Error("Empty object body");
      return res.Body.transformToByteArray();
    },

    async put(key: string, body: Uint8Array, contentType: string): Promise<void> {
      await client.send(
        new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }),
      );
    },

    /**
     * Stream an object of unknown length (a month's zip) as a multipart upload,
     * so the worker never holds the whole file in memory.
     */
    async uploadStream(key: string, body: Readable, contentType: string): Promise<void> {
      await new Upload({
        client,
        params: { Bucket, Key: key, Body: body, ContentType: contentType },
      }).done();
    },

    /** Idempotent: deleting a missing key succeeds. */
    async delete(key: string): Promise<void> {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },

    /** Create the bucket if missing (local dev and tests; the R2 bucket is made in the dashboard). */
    async ensureBucket(): Promise<void> {
      try {
        await client.send(new HeadBucketCommand({ Bucket }));
      } catch (err) {
        if (!isNotFound(err)) throw err;
        await client.send(new CreateBucketCommand({ Bucket }));
      }
    },

    destroy: () => client.destroy(),
  };
}

export type Storage = ReturnType<typeof createStorage>;

function isNotFound(err: unknown): boolean {
  if (err instanceof NotFound) return true;
  return err instanceof S3ServiceException && err.$metadata.httpStatusCode === 404;
}
