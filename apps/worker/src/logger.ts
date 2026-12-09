import pino from "pino";

// Log IDs, counts and durations only. Never bill contents, images or GSTINs.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "worker" },
});
