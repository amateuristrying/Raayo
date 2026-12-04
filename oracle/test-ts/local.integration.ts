import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import {
  Contract,
  ContractFactory,
  JsonRpcProvider,
  Wallet,
  id,
  toBeHex,
} from "ethers";
import { loadBundle, parameters } from "../src/evidence.js";
import {
  canonical,
  configHash,
  digest,
  domain,
  requestId,
  type Report,
} from "../src/protocol.js";
import type { Job } from "../src/operator.js";
import { readVerifiedResult } from "../src/consumer.js";

test("disposable Anvil: four processes, numeric/announcement finality, social abstention and replay safety", {
  timeout: 60000,
}, async () => {
  const temp = mkdtempSync(join(tmpdir(), "raayo-anvil-"));
  const reservation = createServer();
  await new Promise<void>((done, reject) => {
    reservation.once("error", reject);
    reservation.listen(0, "127.0.0.1", done);
  });
  const address = reservation.address();
  assert.ok(address && typeof address !== "string");
  const port = address.port;
  await new Promise<void>((done) => reservation.close(() => done()));
  const nativeAnvil = createRequire(import.meta.url).resolve(
    `@foundry-rs/anvil-${process.platform}-${process.arch === "x64" ? "amd64" : process.arch}/bin/anvil${process.platform === "win32" ? ".exe" : ""}`,
  );
  const server = spawn(
    nativeAnvil,
    [
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--chain-id",
      "31337",
      "--timestamp",
      "1",
      "--silent",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let serverError = "";
  server.stderr.on("data", (chunk) => {
    serverError += String(chunk).slice(0, 2048);
  });
  const provider = new JsonRpcProvider(`http://127.0.0.1:${port}`, 31337, {
    staticNetwork: true,
    cacheTimeout: -1,
  });
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null)
        throw new Error(`Local Anvil exited: ${serverError}`);
      try {
        await provider.send("eth_chainId", []);
        ready = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    assert.ok(ready, "Anvil did not start");
    const client = String(await provider.send("web3_clientVersion", []));
    assert.match(client, /anvil/i);
    const signer = await provider.getSigner(0);
    const artifact = JSON.parse(
      readFileSync("out/RaayoOracle.sol/RaayoOracle.json", "utf8"),
    ) as {
      abi: ConstructorParameters<typeof Contract>[1];
      bytecode: { object: string };
    };
    const wallets = [1, 2, 3, 4]
      .map((n) => new Wallet(toBeHex(n, 32)))
      .sort((a, b) =>
        a.address.toLowerCase().localeCompare(b.address.toLowerCase()),
      );
    const ops = wallets.map((w) => w.address),
      salt = `0x${randomBytes(32).toString("hex")}`;
    const deployed = await new ContractFactory(
      artifact.abi,
      artifact.bytecode.object,
      signer,
    ).deploy(ops, salt);
    await deployed.waitForDeployment();
    const instance = await deployed.getAddress();
    const oracle = new Contract(instance, artifact.abi, signer),
      requester = await signer.getAddress(),
      d = domain(31337n, instance, salt);
    const warp = async (t: number) => {
      await provider.send("evm_setNextBlockTimestamp", [t]);
      await provider.send("evm_mine", []);
    };
    const makeJob = (fixture: string, nonce: bigint): Job => {
      const p = parameters(loadBundle("fixtures", fixture).spec);
      return {
        fixture,
        chainId: "31337",
        instance,
        salt,
        requester,
        nonce: nonce.toString(),
        operators: ops,
        expectedRequestId: requestId(p, d, requester, nonce, configHash(ops)),
      };
    };
    const runOperators = (job: Job) => {
      const file = join(temp, "job.json");
      writeFileSync(file, canonical(job));
      return wallets.map((w, i) =>
        spawnSync(
          process.execPath,
          [
            "dist/src/operator-process.js",
            file,
            resolve("fixtures"),
            join(temp, `operator-${i}`),
          ],
          {
            env: { ...process.env, LOCAL_TEST_OPERATOR_KEY: w.privateKey },
            encoding: "utf8",
            timeout: 10000,
            maxBuffer: 65536,
          },
        ),
      );
    };
    const numeric = makeJob("numeric", 0n),
      announcement = makeJob("announcement", 1n),
      social = makeJob("social-copies", 2n);
    for (const job of [numeric, announcement, social])
      await (
        await oracle.getFunction("createRequest")(
          parameters(loadBundle("fixtures", job.fixture).spec),
          BigInt(job.nonce),
        )
      ).wait();
    await warp(300);
    for (const [job, value] of [
      [numeric, 42],
      [announcement, 1],
    ] as const) {
      const processes = runOperators(job);
      for (const result of processes)
        assert.equal(result.status, 0, result.stderr);
      const attestations = processes.map(
        (r) =>
          JSON.parse(r.stdout) as {
            report: Report;
            signature: string;
            signer: string;
          },
      );
      const first = attestations[0];
      assert.ok(first);
      for (const a of attestations) assert.deepEqual(a.report, first.report);
      const repeated = runOperators(job);
      assert.equal(
        repeated[0]?.stdout,
        processes[0]?.stdout,
        "restart replay differs",
      );
      assert.equal(
        await oracle.getFunction("reportDigest")(first.report),
        digest(d, first.report),
      );
      const snapshot = await provider.send("evm_snapshot", []);
      await (
        await oracle.getFunction("propose")(
          first.report,
          attestations.map((a) => a.signature),
        )
      ).wait();
      assert.equal(
        (await oracle.getFunction("result")(job.expectedRequestId))[0],
        false,
      );
      await assert.rejects(
        oracle.getFunction("finalize").staticCall(job.expectedRequestId),
      );
      const req = await oracle.getFunction("getRequest")(job.expectedRequestId);
      await warp(Number(req.proposedAt) + 10);
      await (
        await oracle.getFunction("finalize")(job.expectedRequestId)
      ).wait();
      const result = await oracle.getFunction("result")(job.expectedRequestId);
      assert.equal(result[0], true);
      assert.equal(result[2], toBeHex(value, 32));
      const expected = {
        requestId: job.expectedRequestId,
        params: parameters(loadBundle("fixtures", job.fixture).spec),
        configuration: configHash(ops),
        domain: d,
      };
      assert.equal(
        (await readVerifiedResult(oracle, expected)).available,
        true,
      );
      await assert.rejects(
        readVerifiedResult(oracle, {
          ...expected,
          params: { ...expected.params, schemaHash: id("wrong-schema") },
        }),
      );
      await assert.rejects(
        readVerifiedResult(oracle, {
          ...expected,
          configuration: id("wrong-config"),
        }),
      );
      const replay = await (
        await oracle.getFunction("finalize")(job.expectedRequestId)
      ).wait();
      assert.equal(replay.logs.length, 0);
      if (job.fixture === "numeric") {
        assert.equal(await provider.send("evm_revert", [snapshot]), true);
        assert.equal(
          (await readVerifiedResult(oracle, expected)).available,
          false,
        );
        await (
          await oracle.getFunction("propose")(
            first.report,
            attestations.map((a) => a.signature),
          )
        ).wait();
        const restored = await oracle.getFunction("getRequest")(
          job.expectedRequestId,
        );
        await warp(Number(restored.proposedAt) + 10);
        await (
          await oracle.getFunction("finalize")(job.expectedRequestId)
        ).wait();
        assert.equal(
          (await readVerifiedResult(oracle, expected)).available,
          true,
        );
      }
      await assert.rejects(
        oracle.getFunction("propose").staticCall(
          { ...first.report, requestId: social.expectedRequestId },
          attestations.map((a) => a.signature),
        ),
      );
    }
    for (const fixture of [
      "social-copies",
      "social-contradiction",
      "social-recycled",
      "social-missing-location",
      "social-missing-time",
      "social-empty",
    ]) {
      for (const result of runOperators({ ...social, fixture })) {
        assert.equal(result.status, 1);
        assert.equal(result.stderr, "Operator refused the local request\n");
      }
    }
    await warp(1000);
    await (await oracle.getFunction("close")(social.expectedRequestId)).wait();
    assert.equal(
      (await oracle.getFunction("getRequest")(social.expectedRequestId)).state,
      5n,
    );
    assert.equal(
      (await oracle.getFunction("result")(social.expectedRequestId))[0],
      false,
    );
    assert.deepEqual(
      await readVerifiedResult(oracle, {
        requestId: social.expectedRequestId,
        params: parameters(loadBundle("fixtures", social.fixture).spec),
        configuration: configHash(ops),
        domain: d,
      }),
      { available: false, state: 5 },
    );
  } finally {
    provider.destroy();
    if (server.exitCode === null) {
      const ended = new Promise<void>((done) =>
        server.once("exit", () => done()),
      );
      server.kill("SIGTERM");
      await ended;
    }
    rmSync(temp, { recursive: true, force: true });
  }
});
