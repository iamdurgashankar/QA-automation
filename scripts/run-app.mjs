import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const mode = process.argv[2] === "start" ? "start" : "dev";
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
let database;
let server;
let stopping = false;

function run(command, args, extraEnv = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, ...extraEnv },
      stdio: "inherit",
      shell: false,
    });
    child.once("error", rejectPromise);
    child.once("exit", (code, signal) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${command} exited with ${signal ?? `code ${code}`}`));
    });
  });
}

async function prepareDatabase() {
  if (process.env.DATABASE_URL) return;

  const databaseDir = resolve(root, ".data", "postgres");
  database = new EmbeddedPostgres({
    databaseDir,
    user: "website_qa",
    password: "website_qa_local",
    port: 54329,
    persistent: true,
    autoRehydrateSymlinks: true,
    initdbFlags: ["--encoding=UTF8", "--no-locale"],
    onLog: (message) => process.stdout.write(`[postgres] ${message}`),
    onError: (error) => console.error("[postgres]", error),
  });
  if (!existsSync(resolve(databaseDir, "PG_VERSION"))) await database.initialise();
  await database.start();

  const client = database.getPgClient();
  await client.connect();
  const result = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", ["website_qa"]);
  if (!result.rowCount) await client.query('CREATE DATABASE "website_qa"');
  await client.end();

  process.env.DATABASE_URL = "postgresql://website_qa:website_qa_local@127.0.0.1:54329/website_qa?schema=public";
  await run(process.execPath, [
    resolve(root, "node_modules", "prisma", "build", "index.js"),
    "migrate",
    "deploy",
    "--schema",
    "src/prisma/schema.prisma",
  ], { DATABASE_URL: process.env.DATABASE_URL });
  await run(process.execPath, [resolve(root, "scripts", "recover-runs.mjs")], {
    DATABASE_URL: process.env.DATABASE_URL,
  });
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  if (server && !server.killed) server.kill(signal ?? "SIGTERM");
  if (database) await database.stop().catch(console.error);
  process.exitCode = signal ? 0 : process.exitCode;
}

async function main() {
  await prepareDatabase();
  if (process.env.DATABASE_URL) {
    await run(process.execPath, [resolve(root, "scripts", "recover-runs.mjs")], {
      DATABASE_URL: process.env.DATABASE_URL,
    });
  }
  const nextArgs = [
    resolve(root, "node_modules", "next", "dist", "bin", "next"),
    mode,
    "-H",
    "127.0.0.1",
  ];
  server = spawn(process.execPath, nextArgs, {
    cwd: root,
    env: {
      ...process.env,
      QA_HEADLESS: process.env.QA_HEADLESS ?? "false",
    },
    stdio: "inherit",
    shell: false,
  });
  server.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
  await new Promise((resolvePromise) => server.once("exit", resolvePromise));
  await shutdown();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

main().catch(async (error) => {
  console.error(error);
  await shutdown();
  process.exitCode = 1;
});
