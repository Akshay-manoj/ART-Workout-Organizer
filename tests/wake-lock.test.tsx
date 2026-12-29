// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useWakeLock } from "@/lib/useWakeLock";

const release = vi.fn(async () => undefined);
const request = vi.fn(async () => ({ release }));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 5, 1) });
  Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("holds the screen on, then lets go after 20 idle minutes", async () => {
  renderHook(() => useWakeLock(new Date(Date.UTC(2026, 5, 1)).toISOString()));
  await act(async () => {});
  expect(request).toHaveBeenCalledOnce();
  await act(async () => void vi.advanceTimersByTime(19 * 60_000));
  expect(release).not.toHaveBeenCalled();
  await act(async () => void vi.advanceTimersByTime(60_000));
  expect(release).toHaveBeenCalledOnce();
});

it("does nothing without a workout, or for one left hours ago", async () => {
  renderHook(() => useWakeLock(null));
  renderHook(() => useWakeLock(new Date(Date.UTC(2026, 4, 31)).toISOString()));
  await act(async () => {});
  expect(request).not.toHaveBeenCalled();
});
