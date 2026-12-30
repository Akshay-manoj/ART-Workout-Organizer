import { cookies } from "next/headers";
import { getAuth } from "@/lib/server/auth";
import { getPool } from "@/lib/server/db";
import { fail, getUser } from "@/lib/server/user";

/** Permanently delete the signed-in user's account and everything they synced. */
export async function DELETE(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return fail(415, "Expected JSON.");
  }
  const user = await getUser();
  if (user instanceof Response) return user;

  const body: unknown = await request.json().catch(() => null);
  const password = (body as { password?: unknown } | null)?.password;
  if (typeof password !== "string" || !password) return fail(400, "Enter your password.");

  let client;
  try {
    client = await getPool().connect();
  } catch (err) {
    console.error("Delete account: database connection failed", err);
    return fail(503, "Database unavailable.");
  }
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [user.id]);
    const { rows: [existing] } = await client.query<{ completed_at: Date | null }>(
      "select completed_at from account_deletions where user_id = $1",
      [user.id]
    );
    if (!existing) {
      await client.query("insert into account_deletions (user_id) values ($1)", [user.id]);
    }
    await client.query("commit");

    if (existing && !existing.completed_at) {
      return fail(409, "Account deletion is pending. Contact support if it does not finish.");
    }

    if (!existing) {
      const { error } = await getAuth()!.deleteUser({ password });
      if (error) {
        const status = error.status ?? 500;
        if (status >= 400 && status < 500) {
          await client.query("delete from account_deletions where user_id = $1", [user.id]);
          if (status === 404) return fail(501, "Account deletion isn't turned on for this app.");
          return fail(400, error.message || "Could not delete the account.");
        }
        return fail(502, "Deletion could not be confirmed. Contact support.");
      }

      await client.query("begin");
      await client.query("delete from sync_records where user_id = $1", [user.id]);
      await client.query("update account_deletions set completed_at = now() where user_id = $1", [user.id]);
      await client.query("commit");
    }
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    console.error("Delete account failed", err);
    return fail(500, "Deletion could not be confirmed. Contact support.");
  } finally {
    client.release();
  }

  // The session cookie is trusted for a few minutes without asking the auth server
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.includes("neon-auth")) {
      store.set(name, "", { path: "/", maxAge: 0, secure: true, httpOnly: true });
    }
  }
  return Response.json({ deleted: true });
}
