export function createShutdown(options: {
  close: () => Promise<void>;
  timeoutMs: number;
  report: (code: "SHUTDOWN_TIMEOUT" | "SHUTDOWN_FAILED") => void;
  fail: () => void;
  terminate: () => void;
}) {
  let stopping: Promise<void> | undefined;
  return () => {
    stopping ??= (async () => {
      const timer = setTimeout(() => {
        options.report("SHUTDOWN_TIMEOUT");
        options.terminate();
      }, options.timeoutMs);
      timer.unref();
      try {
        await options.close();
      } catch {
        options.report("SHUTDOWN_FAILED");
        options.fail();
      } finally {
        clearTimeout(timer);
      }
    })();
    return stopping;
  };
}
