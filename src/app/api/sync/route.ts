import { getAuth } from "@/lib/server/auth";
import { getPool } from "@/lib/server/db";
import {
  MAX_CHANGES,
  MAX_RECORD_CHARS,
  SYNC_KINDS,
  type SyncKind,
  type SyncRequest,
  type SyncResponse,
  type SyncUser,
} from "@/lib/sync-types";
import { isValidRecord } from "@/lib/validate";

const PAGE_SIZE = 200;
const MAX_RECORDS_PER_USER = 20_000;

function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

async function getUser(): Promise<SyncUser | Response> {
  const auth = getAuth();
  if (!auth) return fail(503, "Cloud sync is not configured.");
  const { data, error } = await auth.getSession();
  if (data?.user) return { id: data.user.id, email: data.user.email };
  // Don't report an auth outage as "signed out"
  if (error && (error.status ?? 500) >= 500) return fail(502, "Sign-in service unavailable.");
  return fail(401, "Not signed in.");
}

export async function GET(): Promise<Response> {
  const user = await getUser();
  return user instanceof Response ? user : Response.json({ user });
}

function isRequest(body: unknown): body is SyncRequest {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Partial<SyncRequest>;
  return (
    typeof b.userId === "string" &&
    Number.isSafeInteger(b.cursor) &&
    Array.isArray(b.changes) &&
    b.changes.length <= MAX_CHANGES &&
    b.changes.every(
      (c) =>
        typeof c === "object" &&
        c !== null &&
        SYNC_KINDS.includes(c.kind) &&
        typeof c.id === "string" &&
        c.id.length > 0 &&
        c.id.length <= 200 &&
        Number.isSafeInteger(c.updatedAt)
    )
  );
}

export async function POST(request: Request): Promise<Response> {
  // Requiring JSON means other sites can't send this with a plain form post
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return fail(415, "Expected JSON.");
  }
  const user = await getUser();
  if (user instanceof Response) return user;

  const body: unknown = await request.json().catch(() => null);
  if (!isRequest(body)) return fail(400, "Invalid sync request.");
  if (body.userId !== user.id) return fail(409, "This device belongs to another account.");

  // One entry per record: Postgres can't upsert the same row twice in a statement
  const accepted = new Map<string, { kind: SyncKind; id: string; data: string | null; at: number }>();
  let rejected = 0;
  for (const c of body.changes) {
    const data = c.data == null ? null : JSON.stringify(c.data);
    const ok =
      data === null ||
      (data.length <= MAX_RECORD_CHARS &&
        !data.includes("\\u0000") && // not storable in jsonb
        isValidRecord(c.kind, c.data) &&
        (c.data as { id: string }).id === c.id);
    if (ok) accepted.set(`${c.kind}:${c.id}`, { kind: c.kind, id: c.id, data, at: c.updatedAt });
    else rejected += 1;
  }
  const rows = [...accepted.values()];

  let client;
  try {
    client = await getPool().connect();
  } catch (err) {
    console.error("Sync: database connection failed", err);
    return fail(503, "Database unavailable.");
  }
  try {
    await client.query("begin");
    // Serialize each user's syncs so revisions commit in order and no device skips one
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [user.id]);

    if (rows.length > 0) {
      await client.query(
        `insert into sync_records (user_id, kind, id, data, updated_at, rev)
         select $1, c.kind, c.id, c.data::jsonb, least(c.at, $6::bigint), nextval('sync_rev')
         from unnest($2::text[], $3::text[], $4::text[], $5::bigint[]) as c(kind, id, data, at)
         on conflict (user_id, kind, id) do update
           set data = excluded.data, updated_at = excluded.updated_at, rev = excluded.rev
           where excluded.updated_at > sync_records.updated_at`,
        [
          user.id,
          rows.map((r) => r.kind),
          rows.map((r) => r.id),
          rows.map((r) => r.data),
          rows.map((r) => r.at),
          Date.now(), // a fast device clock must not win forever
        ]
      );
      const { rows: count } = await client.query<{ n: number }>(
        "select count(*)::int as n from sync_records where user_id = $1",
        [user.id]
      );
      if (count[0].n > MAX_RECORDS_PER_USER) {
        await client.query("rollback");
        return fail(413, "Cloud storage limit reached.");
      }
    }

    const { rows: found } = await client.query<{
      kind: SyncKind;
      id: string;
      data: unknown;
      updated_at: string;
      rev: string;
    }>(
      `select kind, id, data, updated_at, rev from sync_records
       where user_id = $1 and rev > $2 order by rev limit $3`,
      [user.id, body.cursor, PAGE_SIZE + 1]
    );
    await client.query("commit");

    const page = found.slice(0, PAGE_SIZE);
    const response: SyncResponse = {
      records: page.map((r) => ({
        kind: r.kind,
        id: r.id,
        data: r.data,
        updatedAt: Number(r.updated_at),
      })),
      cursor: page.length > 0 ? Number(page[page.length - 1].rev) : body.cursor,
      hasMore: found.length > PAGE_SIZE,
      rejected,
    };
    return Response.json(response);
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    console.error("Sync failed", err);
    return fail(500, "Sync failed.");
  } finally {
    client.release();
  }
}
