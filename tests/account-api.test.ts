import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getSession: vi.fn(), deleteUser: vi.fn(), query: vi.fn(), release: vi.fn(), setCookie: vi.fn(),
}));
vi.mock("@/lib/server/auth", () => ({
  getAuth: () => ({ getSession: m.getSession, deleteUser: m.deleteUser }),
}));
vi.mock("@/lib/server/db", () => ({
  getPool: () => ({ connect: async () => ({ query: m.query, release: m.release }) }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [{ name: "__Secure-neon-auth.session_token" }, { name: "theme" }],
    set: m.setCookie,
  }),
}));

import { DELETE } from "@/app/api/account/route";

const send = (body: unknown = { password: "secret" }) =>
  DELETE(
    new Request("http://localhost/api/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
const statements = () => m.query.mock.calls.map(([sql]) => String(sql).split(" ")[0]);

beforeEach(() => {
  vi.resetAllMocks();
  m.query.mockResolvedValue({ rows: [] });
  m.getSession.mockResolvedValue({ data: { user: { id: "user_a", email: "a@example.test" } } });
  m.deleteUser.mockResolvedValue({ data: {}, error: null });
});

it("deletes only this user's data, then signs the browser out", async () => {
  expect((await send()).status).toBe(200);
  expect(m.deleteUser).toHaveBeenCalledWith({ password: "secret" });
  expect(m.query).toHaveBeenCalledWith("delete from sync_records where user_id = $1", ["user_a"]);
  expect(statements().at(-1)).toBe("commit");
  expect(m.setCookie).toHaveBeenCalledOnce();
  expect(m.setCookie.mock.calls[0]).toMatchObject(["__Secure-neon-auth.session_token", "", { maxAge: 0 }]);
  expect(m.release).toHaveBeenCalledOnce();
});

it.each([
  [400, 400],
  [404, 501],
  [503, 502],
])("preserves workout data if the account can't be deleted (%i)", async (status, expected) => {
  m.deleteUser.mockResolvedValue({ data: null, error: { status, message: "no" } });
  expect((await send()).status).toBe(expected);
  expect(statements()).toContain("commit");
  expect(m.query).not.toHaveBeenCalledWith("delete from sync_records where user_id = $1", ["user_a"]);
  const cleared = m.query.mock.calls.some(([sql]) => String(sql).startsWith("delete from account_deletions"));
  expect(cleared).toBe(status < 500);
  expect(m.setCookie).not.toHaveBeenCalled();
});

it("needs a signed-in user and a password", async () => {
  expect((await send({})).status).toBe(400);
  m.getSession.mockResolvedValue({ data: null });
  expect((await send()).status).toBe(401);
  expect(m.query).not.toHaveBeenCalled();
});

it("does not submit another Auth request while deletion is pending", async () => {
  m.query.mockImplementation(async (sql: string) => ({
    rows: sql.startsWith("select completed_at") ? [{ completed_at: null }] : [],
  }));

  expect((await send()).status).toBe(409);
  expect(m.deleteUser).not.toHaveBeenCalled();
});
