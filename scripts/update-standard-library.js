#!/usr/bin/env node

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function normalizeModules(catalog) {
  if (!Array.isArray(catalog.modules)) {
    throw new Error("标准库命令没有返回 modules 数组");
  }
  return catalog.modules.map((module) => ({
    name: String(module.name),
    description: module.description ? String(module.description) : "",
    members: Array.isArray(module.members)
      ? module.members.map((member) => ({
          name: String(member.name),
          signature: member.signature ? String(member.signature) : "",
          kind: member.kind ? String(member.kind) : "function",
          errors: Array.isArray(member.errors) ? member.errors.map(String) : [],
        }))
      : [],
  }));
}

function readLiveCatalog(executable) {
  const output = execFileSync(executable, ["标准库", "--json"], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  const catalog = JSON.parse(output);
  const version = JSON.parse(
    execFileSync(executable, ["version", "--json"], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
    })
  );
  return {
    coreVersion: String(version.version || ""),
    modules: normalizeModules(catalog),
  };
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--check");
  const positional = args.filter((arg) => arg !== "--check");
  const executable = positional[0] || process.env.YANXU_BIN || "yanxu";
  const target = path.join(__dirname, "..", "resources", "standard-library.json");

  const live = readLiveCatalog(executable);

  if (checkOnly) {
    const existing = JSON.parse(fs.readFileSync(target, "utf8"));
    const existingModules = normalizeModules(existing);
    const liveJson = JSON.stringify(live.modules);
    const existingJson = JSON.stringify(existingModules);
    if (liveJson !== existingJson) {
      throw new Error(
        `内置标准库快照（coreVersion=${existing.coreVersion || "未知"}）与当前 ${executable}（${live.coreVersion}）不一致；请运行 npm run update-stdlib 更新。`
      );
    }
    process.stdout.write(
      `标准库快照校验通过：${existingModules.length} 个模块与言序 ${live.coreVersion} 完全一致。\n`
    );
    return;
  }

  const normalized = {
    generatedAt: new Date().toISOString(),
    coreVersion: live.coreVersion,
    modules: live.modules,
  };
  fs.writeFileSync(target, `${JSON.stringify(normalized, null, 2)}\n`);
  process.stdout.write(
    `已更新 ${target}（${normalized.modules.length} 个模块，言序 ${normalized.coreVersion}）\n`
  );
}

if (require.main === module) {
  main();
}

module.exports = { normalizeModules, readLiveCatalog };
