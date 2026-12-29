import { beforeEach, expect, it, vi } from "vitest";

const { getSession, connect } = vi.hoisted(() => ({ getSession: vi.fn(), connect: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getAuth: () => ({ getSession }) }));
vi.mock("@/lib/server/db", () => ({ getPool: () => ({ connect }) }));

import { GET, POST } from "@/app/api/sync/route";

const post = (body: unknown, type = "application/json") =>
  POST(
    new Request("http://localhost/api/sync", {
      method: "POST",
      headers: { "Content-Type": type },
      body: JSON.stringify(body),
    })
  );
const valid = { userId: "user_a", cursor: 0, changes: [] };

beforeEach(() => {
  connect.mockReset();
  getSession.mockReset().mockResolvedValue({ data: { user: { id: "user_a", email: "a@example.test" } } });
});

it("refuses signed-out visitors", async () => {
  getSession.mockResolvedValue({ data: null });
  expect((await GET()).status).toBe(401);
  expect((await post(valid)).status).toBe(401);
  expect(connect).not.toHaveBeenCalled();
});

it("refuses data that belongs to another account", async () => {
  expect((await post({ ...valid, userId: "user_b" })).status).toBe(409);
  expect(connect).not.toHaveBeenCalled();
});

it("refuses malformed requests", async () => {
  expect((await post({ ...valid, cursor: "0" })).status).toBe(400);
  expect((await post(valid, "text/plain")).status).toBe(415);
  expect(connect).not.toHaveBeenCalled();
});
