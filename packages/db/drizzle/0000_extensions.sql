-- Hand-written: drizzle-kit does not generate CREATE EXTENSION.
-- pg_trgm: trigram index for fuzzy vendor search (bills.vendor_name).
-- vector: pgvector, for embedding-based duplicate detection / search later.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS vector;
