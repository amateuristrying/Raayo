import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const [tool, ...args] = process.argv.slice(2);
if (tool !== "forge" && tool !== "anvil")
  throw new Error("Unsupported local tool");
const arch = process.arch === "x64" ? "amd64" : process.arch;
const extension = process.platform === "win32" ? ".exe" : "";
const binary = createRequire(import.meta.url).resolve(
  `@foundry-rs/${tool}-${process.platform}-${arch}/bin/${tool}${extension}`,
);
const result = spawnSync(binary, args, { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
