import type { Database } from "@billbuddy/db";
import type { Producer } from "@billbuddy/queue";
import type { Storage } from "@billbuddy/storage";

/** Everything a processor touches, passed in so tests can point it at their own DB, bucket and Redis. */
export type Deps = { db: Database; storage: Storage; producer: Producer };
