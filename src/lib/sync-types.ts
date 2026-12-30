export const SYNC_KINDS = ["programs", "cycles", "sessions", "settings", "measurements", "expenses"] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

export interface SyncRecord {
  kind: SyncKind;
  id: string;
  /** Null marks a deletion. */
  data: unknown;
  /** When the edit was made (epoch ms). The newest edit wins. */
  updatedAt: number;
}

export interface SyncUser {
  id: string;
  email: string;
}

export interface SyncRequest {
  /** Account this device's data belongs to; the server refuses a mismatch. */
  userId: string;
  cursor: number;
  changes: SyncRecord[];
}

export interface SyncResponse {
  records: SyncRecord[];
  cursor: number;
  hasMore: boolean;
  /** Changes refused as malformed or too large. */
  rejected: number;
  rejectedRecords: Pick<SyncRecord, "kind" | "id">[];
}

export const MAX_CHANGES = 200;
export const MAX_RECORD_CHARS = 300_000;
