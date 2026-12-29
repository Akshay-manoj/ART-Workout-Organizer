import { createNeonAuth } from "@neon/auth/next/server";

type NeonAuth = ReturnType<typeof createNeonAuth>;
let instance: NeonAuth | null = null;

/** Null when cloud sync isn't configured; the sign-in screen then says so. */
export function getAuth(): NeonAuth | null {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!baseUrl || !secret || !process.env.DATABASE_URL) return null;
  instance ??= createNeonAuth({ baseUrl, cookies: { secret } });
  return instance;
}
