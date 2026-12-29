import type { SyncUser } from "@/lib/sync-types";
import { getAuth } from "./auth";

export function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/** The signed-in user, or the response to send instead. */
export async function getUser(): Promise<SyncUser | Response> {
  const auth = getAuth();
  if (!auth) return fail(503, "Cloud sync is not configured.");
  const { data, error } = await auth.getSession();
  if (data?.user) return { id: data.user.id, email: data.user.email };
  // Don't report an auth outage as "signed out"
  if (error && (error.status ?? 500) >= 500) return fail(502, "Sign-in service unavailable.");
  return fail(401, "Not signed in.");
}
