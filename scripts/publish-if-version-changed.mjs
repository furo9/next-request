import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = await import(pathToFileURL(path.join(root, "package.json")), {
  with: { type: "json" },
}).then((module) => module.default);
const dryRun = process.argv.includes("--dry-run");
const status = publicationStatus(manifest.name, manifest.version);

if (status === "published") {
  console.log(
    `Skipping ${manifest.name}@${manifest.version}; it is already published.`,
  );
  process.exit(0);
}
if (
  status === "uninitialized" &&
  !dryRun &&
  process.env.ALLOW_INITIAL_PUBLISH !== "true"
) {
  console.log(
    `Skipping ${manifest.name}@${manifest.version}; initial publish is disabled.`,
  );
  process.exit(0);
}

const archiveDirectory = await mkdtemp(path.join(tmpdir(), "next-request-"));
try {
  run("pnpm", ["pack", "--pack-destination", archiveDirectory]);
  const [archiveName] = await readdir(archiveDirectory);
  run("npm", [
    "publish",
    path.join(archiveDirectory, archiveName),
    "--access",
    "public",
    ...(dryRun ? ["--dry-run"] : []),
  ]);
  console.log(
    `${dryRun ? "Validated" : "Published"} ${manifest.name}@${manifest.version}.`,
  );
} finally {
  await rm(archiveDirectory, { recursive: true, force: true });
}

function publicationStatus(name, version) {
  if (npmViewExists(`${name}@${version}`)) return "published";
  return npmViewExists(name) ? "unpublished-version" : "uninitialized";
}

function npmViewExists(specifier) {
  const result = run("npm", ["view", specifier, "version", "--json"], {
    capture: true,
    allowFailure: true,
  });
  if (result.status === 0) return true;

  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  if (output.includes("E404") || output.includes("Not Found")) return false;
  throw new Error(`Unable to check ${specifier} on npm:\n${output}`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    shell: process.platform === "win32",
    stdio: options.capture ? "pipe" : "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${command} ${args.join(" ")} exited with ${result.status}.`);
  }
  return result;
}
