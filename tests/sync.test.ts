import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncRecord, SyncRequest, SyncResponse } from "@/lib/sync-types";
import { finishedSession, programs } from "./helpers";

/** In-memory stand-in for the sync API, with the same newest-edit-wins rule. */
class FakeServer {
  user = { id: "user_a", email: "a@example.test" };
  rejectId: string | null = null;
  private rows = new Map<string, SyncRecord & { rev: number; owner: string }>();
  private rev = 0;

  fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    if (url === "/api/account") {
      if (JSON.parse(String(init?.body)).password !== "right") {
        return Response.json({ error: "Invalid password" }, { status: 400 });
      }
      this.rows.clear();
      return Response.json({ deleted: true });
    }
    if (!init?.body) return Response.json({ user: this.user });
    const body = JSON.parse(String(init.body)) as SyncRequest;
    if (body.userId !== this.user.id) return Response.json({ error: "Other account" }, { status: 409 });
    const rejectedRecords: SyncResponse["rejectedRecords"] = [];
    for (const c of body.changes) {
      if (c.id === this.rejectId) {
        rejectedRecords.push({ kind: c.kind, id: c.id });
        continue;
      }
      const key = `${body.userId}:${c.kind}:${c.id}`;
      const current = this.rows.get(key);
      if (!current || c.updatedAt > current.updatedAt) {
        this.rows.set(key, { ...c, owner: body.userId, rev: ++this.rev });
      }
    }
    const found = [...this.rows.values()]
      .filter((r) => r.owner === body.userId && r.rev > body.cursor)
      .sort((a, b) => a.rev - b.rev);
    const response: SyncResponse = {
      records: found.map(({ kind, id, data, updatedAt }) => ({ kind, id, data, updatedAt })),
      cursor: found.at(-1)?.rev ?? body.cursor,
      hasMore: false,
      rejected: rejectedRecords.length,
      rejectedRecords,
    };
    return Response.json(response);
  };
}

/** A phone or computer with its own database and its own copy of the app. */
class Device {
  idb = new IDBFactory();
  private storage = new Map<string, string>();
  db!: typeof import("@/lib/db");
  sync!: typeof import("@/lib/sync");

  /** Make this the device the app is running on. */
  use() {
    const storage = this.storage;
    vi.stubGlobal("window", {
      indexedDB: this.idb,
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => void storage.set(k, v),
        removeItem: (k: string) => void storage.delete(k),
      },
    });
    return this;
  }
  async open() {
    this.use();
    vi.resetModules();
    this.db = await import("@/lib/db");
    this.sync = await import("@/lib/sync");
    await this.db.loadAndSeedDatabase();
    return this;
  }
  async syncNow() {
    this.use();
    await this.sync.syncNow(true);
    expect(this.sync.getSyncStatus().state).toBe("synced");
  }
  async sessions() {
    return (await this.use().db.loadAndSeedDatabase()).sessions;
  }
}

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
  vi.stubGlobal("fetch", server.fetch);
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const workout = finishedSession(programs[0], 0, 1, 0);

describe("sync", () => {
  it("keeps rejected edits queued while uploading other workouts", async () => {
    const phone = await new Device().open();
    await phone.syncNow();
    server.rejectId = workout.id;
    await phone.db.saveSession(workout);
    await phone.db.saveSession({ ...workout, id: "accepted-workout" });

    await phone.sync.syncNow();
    expect(phone.sync.getSyncStatus()).toMatchObject({ state: "error", rejectedCount: 1 });
    expect((await phone.db.readOutbox(100, 1e6)).map(({ id }) => id)).toEqual([workout.id]);

    const second = await new Device().open();
    await second.syncNow();
    expect((await second.sessions()).map(({ id }) => id)).toContain("accepted-workout");
    expect((await second.sessions()).map(({ id }) => id)).not.toContain(workout.id);

    server.rejectId = null;
    await phone.syncNow();
    expect(await phone.db.readOutbox(100, 1e6)).toEqual([]);
  });

  it("copies workouts and later deletions to another device", async () => {
    const phone = await new Device().open();
    await phone.db.saveSession(workout);
    await phone.syncNow();

    const laptop = await new Device().open();
    await laptop.syncNow();
    expect((await laptop.sessions()).map((s) => s.id)).toEqual([workout.id]);

    await laptop.db.removeSession(workout.id);
    await laptop.syncNow();
    await phone.syncNow();
    expect(await phone.sessions()).toEqual([]);
  });

  it("keeps the newest edit, whichever device syncs first", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 5, 1) });
    const phone = await new Device().open();
    await phone.db.saveSession(workout);
    await phone.syncNow();
    const laptop = await new Device().open();
    await laptop.syncNow();

    vi.setSystemTime(Date.UTC(2026, 5, 2));
    await phone.use().db.saveSession({ ...workout, notes: "older" });
    vi.setSystemTime(Date.UTC(2026, 5, 3));
    await laptop.use().db.saveSession({ ...workout, notes: "newer" });

    await laptop.syncNow();
    await phone.syncNow();
    await laptop.syncNow();
    expect((await phone.sessions())[0].notes).toBe("newer");
    expect((await laptop.sessions())[0].notes).toBe("newer");
  });

  it("shares remembered swaps", async () => {
    const phone = await new Device().open();
    await phone.syncNow();
    const laptop = await new Device().open();
    await laptop.syncNow();

    const { settings } = await phone.use().db.loadAndSeedDatabase();
    const swaps = { some_id: { from: "Leg Press", to: "Hack Squat" } };
    await phone.db.saveSettings({ ...settings, swaps });
    await phone.syncNow();
    await laptop.syncNow();
    expect((await laptop.db.loadAndSeedDatabase()).settings.swaps).toEqual(swaps);
  });

  it("locks when another account signs in, and never mixes their workouts", async () => {
    const phone = await new Device().open();
    await phone.db.saveSession(workout);
    await phone.syncNow();

    server.user = { id: "user_b", email: "b@example.test" };
    await phone.sync.syncNow(true);
    expect(phone.sync.getSyncStatus()).toMatchObject({ state: "other-account", signedIn: false });

    await phone.sync.switchToCurrentAccount();
    expect(await phone.sessions()).toEqual([]);
  });
});

it("updates saved starter programs in the browser database, but not edited ones", async () => {
  const phone = await new Device().open();
  const [first, second] = (await phone.db.loadAndSeedDatabase()).programs;
  await phone.db.saveProgram({ ...first, description: "old version" });
  await phone.db.saveProgram({ ...second, description: "mine", updatedAt: "2099-01-01T00:00:00.000Z" });

  await phone.open(); // restart the app on the same data
  // Read what was stored, not just what was returned
  const stored = await phone.db.exportDatabase();
  const text = (id: string) => stored.programs.find((p) => p.id === id)?.description;
  expect(text(first.id)).toBe(first.description);
  expect(text(second.id)).toBe("mine");
});

const measurement = {
  id: "body_2026-06-01", date: "2026-06-01", unit: "kg" as const,
  values: { weight: 72.5 }, updatedAt: "2026-06-01T08:00:00.000Z",
};

it("syncs measurements and exercise notes", async () => {
  const phone = await new Device().open();
  await phone.syncNow();
  const laptop = await new Device().open();
  await laptop.syncNow();

  const { settings } = await phone.use().db.loadAndSeedDatabase();
  const exercisePrefs = { "leg press": { note: "seat at 4" } };
  await phone.db.saveSettings({ ...settings, exercisePrefs });
  await phone.db.saveMeasurement(measurement);
  await phone.syncNow();
  await laptop.syncNow();
  const state = await laptop.db.loadAndSeedDatabase();
  expect(state.measurements).toEqual([measurement]);
  expect(state.settings.exercisePrefs).toEqual(exercisePrefs);
});

describe("deleting the account", () => {
  it("changes nothing when the password is wrong", async () => {
    const phone = await new Device().open();
    await phone.db.saveSession(workout);
    await phone.syncNow();
    await expect(phone.sync.deleteAccount("wrong")).rejects.toThrow("Invalid password");
    expect(phone.sync.getSyncStatus().signedIn).toBe(true);
    expect(await phone.sessions()).toHaveLength(1);
  });

  it("clears the device, locks the app and leaves nothing to upload", async () => {
    const phone = await new Device().open();
    await phone.db.saveSession(workout);
    await phone.db.saveMeasurement(measurement);
    await phone.syncNow();
    await phone.sync.deleteAccount("right");
    expect(phone.sync.getSyncStatus()).toMatchObject({ signedIn: false, user: null });
    const state = await phone.db.loadAndSeedDatabase();
    expect([state.sessions, state.measurements]).toEqual([[], []]);
    expect(await phone.db.getSyncMeta()).toBeNull();
    expect(await phone.db.readOutbox(100, 1e6)).toEqual([]);
  });
});

it("keeps measurements when restoring a backup made before they existed", async () => {
  const phone = await new Device().open();
  await phone.db.saveMeasurement(measurement);
  const backup = await phone.db.exportDatabase();
  expect(backup.measurements).toEqual([measurement]);
  delete backup.measurements;
  expect((await phone.db.importDatabase(backup)).measurements).toEqual([measurement]);
  expect((await phone.db.exportDatabase()).measurements).toEqual([measurement]);
});

it("upgrades a device from the previous version without losing workouts", async () => {
  const phone = new Device();
  await new Promise<void>((resolve, reject) => {
    const open = phone.idb.open("art-workout-organiser-db", 2);
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => {
      for (const n of ["programs", "cycles", "sessions", "settings", "meta"]) {
        open.result.createObjectStore(n, { keyPath: "id" });
      }
      open.result.createObjectStore("outbox", { keyPath: ["kind", "id"] });
      open.transaction!.objectStore("sessions").put(workout);
    };
    open.onsuccess = () => {
      open.result.close();
      resolve();
    };
  });
  await phone.open();
  expect(phone.db.canSync()).toBe(true); // the real database, not the fallback
  expect((await phone.sessions()).map((s) => s.id)).toEqual([workout.id]);
  await phone.db.saveMeasurement(measurement);
  expect((await phone.db.loadAndSeedDatabase()).measurements).toEqual([measurement]);
});

it("moves the old Monday-Saturday default to weekdays once, then keeps the user's choice", async () => {
  const phone = new Device();
  phone.use();
  await phone.open();
  const { settings } = await phone.db.loadAndSeedDatabase();
  const six = [1, 2, 3, 4, 5, 6];
  await phone.db.saveSettings({ ...settings, trainingDays: six, migrationVersion: 1 });
  expect((await phone.db.loadAndSeedDatabase()).settings.trainingDays).toEqual([1, 2, 3, 4, 5]);
  await phone.db.saveSettings({ ...settings, trainingDays: six });
  expect((await phone.db.loadAndSeedDatabase()).settings.trainingDays).toEqual(six);
});

it("syncs gym fees, preserves them across legacy imports and syncs deletion", async () => {
  const phone = await new Device().open();
  await phone.syncNow();
  const fee = {
    id: "fee-1", category: "Membership fees", date: "2026-02-01",
    currency: "INR", cents: 95000, note: "Monthly", updatedAt: new Date().toISOString(),
  };
  await phone.db.saveExpense(fee);
  await phone.syncNow();
  const laptop = await new Device().open();
  await laptop.syncNow();
  const backup = await laptop.db.exportDatabase();
  expect(backup.expenses).toEqual([fee]);
  delete backup.expenses;
  expect((await laptop.db.importDatabase(backup)).expenses).toEqual([fee]);
  await laptop.db.removeExpense(fee.id);
  await laptop.syncNow();
  await phone.syncNow();
  expect((await phone.db.exportDatabase()).expenses).toEqual([]);
});
