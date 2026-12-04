import { afterEach, expect, it, vi } from "vitest";
import { createShutdown } from "../src/shutdown.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

afterEach(() => {
  vi.useRealTimers();
});
it("runs shutdown once and waits for close", async () => {
  let complete!: () => void;
  const close = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const options = {
    close,
    timeoutMs: 1000,
    report: vi.fn(),
    fail: vi.fn(),
    terminate: vi.fn(),
  };
  const stop = createShutdown(options);
  const first = stop();
  expect(stop()).toBe(first);
  expect(close).toHaveBeenCalledOnce();
  complete();
  await first;
  expect(options.report).not.toHaveBeenCalled();
});
it("forces termination at the configured deadline", async () => {
  vi.useFakeTimers();
  let complete!: () => void;
  const options = {
    close: () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
    timeoutMs: 1000,
    report: vi.fn(),
    fail: vi.fn(),
    terminate: vi.fn(),
  };
  const stopped = createShutdown(options)();
  await vi.advanceTimersByTimeAsync(1000);
  expect(options.terminate).toHaveBeenCalledOnce();
  expect(options.report).toHaveBeenCalledWith("SHUTDOWN_TIMEOUT");
  complete();
  await stopped;
});
it("reports cleanup failures without raw errors", async () => {
  const options = {
    close: async () => {
      throw new Error("secret");
    },
    timeoutMs: 1000,
    report: vi.fn(),
    fail: vi.fn(),
    terminate: vi.fn(),
  };
  await createShutdown(options)();
  expect(options.report).toHaveBeenCalledExactlyOnceWith("SHUTDOWN_FAILED");
  expect(options.fail).toHaveBeenCalledOnce();
});
it("drains an in-flight request before closing its database", async () => {
  let release!: () => void;
  let started!: () => void;
  const readyStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const database = {
    ready: () =>
      new Promise<boolean>((resolve) => {
        release = () => resolve(true);
        started();
      }),
    close: vi.fn(async () => {}),
  };
  const app = await buildApp(
    loadConfig({
      DATABASE_URL: "postgresql://app:p@localhost/test",
      DATABASE_TLS: "disable",
      CORS_ORIGINS: "http://localhost:5178",
      LOG_LEVEL: "silent",
    }),
    { database },
  );
  const response = app.inject("/health/ready").then((result) => result);
  await readyStarted;
  const stopped = app.close();
  expect(database.close).not.toHaveBeenCalled();
  release();
  expect((await response).statusCode).toBe(200);
  await stopped;
  expect(database.close).toHaveBeenCalledOnce();
});
