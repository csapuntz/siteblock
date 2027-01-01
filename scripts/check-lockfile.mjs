import { readFileSync } from "node:fs";

// Minimum stable versions, applied to every copy in the lockfile.
const versionFloors = new Map([["minimatch", "11.0.31"]]);

function meetsFloor(version, floor) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(
    version,
  );
  if (!match) return false;

  const minimum = floor.split(".").map(BigInt);
  for (const [index, part] of match.slice(1, 4).entries()) {
    const actual = BigInt(part);
    if (actual !== minimum[index]) return actual > minimum[index];
  }
  return !match[4];
}

const { packages } = JSON.parse(
  readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"),
);

for (const [path, { name, version }] of Object.entries(packages)) {
  const installedName = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(
    path,
  )?.[1];
  if (!installedName) continue;

  // npm records the real name separately for aliased packages.
  const packageName = name ?? installedName;
  const floor = versionFloors.get(packageName);
  if (floor && !meetsFloor(version, floor)) {
    console.error(
      `${path}: expected ${packageName} >= ${floor}, found ${version ?? "no version"}`,
    );
    process.exitCode = 1;
  }
}
