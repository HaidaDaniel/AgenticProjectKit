import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

import { promisify } from "node:util";

import { detectQualityCapabilities } from "./index.js";
import { scanRepository } from "../scanners/index.js";

const execFileAsync = promisify(execFile);

async function withTempDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "apk-quality-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { force: true, recursive: true, maxRetries: 5, retryDelay: 20 });
  }
}

function statusOf(result: Awaited<ReturnType<typeof detectQualityCapabilities>>, id: string) {
  return result.capabilities.find((capability) => capability.id === id);
}

async function gitInit(directory: string): Promise<(...args: string[]) => Promise<unknown>> {
  const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
  await git("init", "--quiet");
  await git("config", "user.email", "codex@example.test");
  await git("config", "user.name", "Codex");
  return git;
}

test("quality detection classifies TypeScript and pnpm evidence without executing commands", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "package.json"), JSON.stringify({
      scripts: {
        lint: "tsc -p tsconfig.json --noEmit",
        test: "node --test",
        build: "tsc -p tsconfig.build.json",
      },
      devDependencies: { typescript: "^6.0.0" },
    }), "utf8");
    await writeFile(join(directory, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
    await writeFile(join(directory, "tsconfig.json"), "{}\n", "utf8");

    const result = await detectQualityCapabilities(directory);

    assert.equal(result.supported, true);
    assert.equal(statusOf(result, "typecheck")?.status, "detected");
    assert.equal(statusOf(result, "lint")?.status, "missing");
    assert.equal(statusOf(result, "tests")?.status, "detected");
    assert.equal(statusOf(result, "build")?.status, "detected");
    assert.equal(result.policy.status, "pass");
  });
});

test("quality detection recognizes alternative commands and platform-neutral markers", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "pyproject.toml"), "[tool.pytest]\n", "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      scripts: {
        check: "ruff check .",
        verify: "pytest --cov",
      },
    }), "utf8");
    await mkdir(join(directory, ".gitlab"), { recursive: true });
    await writeFile(join(directory, ".gitlab-ci.yml"), "test: {}\n", "utf8");
    await writeFile(join(directory, ".pre-commit-config.yaml"), "repos: []\n", "utf8");

    const result = await detectQualityCapabilities(directory);

    assert.equal(statusOf(result, "lint")?.status, "detected");
    assert.equal(statusOf(result, "tests")?.status, "detected");
    assert.equal(statusOf(result, "coverage")?.status, "detected");
    assert.equal(statusOf(result, "hooks")?.status, "detected");
    assert.equal(statusOf(result, "ci")?.status, "detected");
  });
});

test("quality detection reads bounded non-Node configuration markers", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "pyproject.toml"), [
      "[tool.ruff]",
      "line-length = 100",
      "[tool.pytest]",
      "testpaths = ['tests']",
      "[tool.coverage.run]",
      "branch = true",
      "[tool.mypy]",
      "files = ['src']",
      "",
    ].join("\n"), "utf8");

    const result = await detectQualityCapabilities(directory);

    assert.equal(result.supported, true);
    assert.equal(statusOf(result, "typecheck")?.status, "detected");
    assert.equal(statusOf(result, "lint")?.status, "detected");
    assert.equal(statusOf(result, "tests")?.status, "detected");
    assert.equal(statusOf(result, "coverage")?.status, "detected");
  });
});

test("quality detection recognizes pytest.ini_options as a test capability", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "pyproject.toml"), [
      "[tool.pytest.ini_options]",
      "testpaths = [\"tests\"]",
      "",
    ].join("\n"), "utf8");

    const result = await detectQualityCapabilities(directory);

    assert.equal(statusOf(result, "tests")?.status, "detected");
    assert.equal(statusOf(result, "tests")?.evidence[0]?.source, "pyproject.toml");
  });
});

test("quality CI detection ignores wrong-type markers and scans past empty directories", async () => {
  await withTempDirectory(async (directory) => {
    await mkdir(join(directory, ".github", "workflows"), { recursive: true });
    await mkdir(join(directory, ".gitlab-ci.yml"), { recursive: true });
    await writeFile(join(directory, ".gitlab-ci.yaml"), "test: {}\n", "utf8");

    const result = await detectQualityCapabilities(directory);
    const ci = statusOf(result, "ci");

    assert.equal(ci?.status, "detected");
    assert.deepEqual(ci?.evidence.map((evidence) => evidence.source), [".gitlab-ci.yaml"]);
  });
});

test("quality detection ignores non-canonical pytest table suffixes", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "pyproject.toml"), "[tool.pytest.ini_options_extra]\ntestpaths = [\"tests\"]\n", "utf8");

    const result = await detectQualityCapabilities(directory);

    assert.equal(statusOf(result, "tests")?.status, "missing");
  });
});

test("quality policy fails only when explicit required evidence is missing or unknown", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }), "utf8");
    const result = await detectQualityCapabilities(directory, {
      required: ["tests", "ci"],
      recommended: ["coverage"],
    });

    assert.equal(result.policy.status, "fail");
    assert.deepEqual(result.policy.missingRequired, ["ci"]);
    assert.deepEqual(result.policy.unknownRequired, []);
    assert.equal(statusOf(result, "coverage")?.disposition, "recommended-missing");
  });
});

test("unsupported repositories remain unknown and conservative", async () => {
  await withTempDirectory(async (directory) => {
    const result = await detectQualityCapabilities(directory, { required: ["tests"], recommended: [] });

    assert.equal(result.supported, false);
    assert.equal(statusOf(result, "tests")?.status, "unknown");
    assert.deepEqual(result.policy.unknownRequired, ["tests"]);
    assert.equal(result.policy.status, "fail");
  });
});

test("quality detection treats tracked package-local Go tests as strong evidence", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await mkdir(join(directory, "internal", "db"), { recursive: true });
    await writeFile(join(directory, "internal", "db", "db_test.go"), "package db\n", "utf8");
    const git = async (...args: string[]) => execFileAsync("git", args, { cwd: directory });
    await git("init", "--quiet");
    await git("config", "user.email", "codex@example.test");
    await git("config", "user.name", "Codex");
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    const result = await detectQualityCapabilities(directory);
    const tests = statusOf(result, "tests");
    assert.equal(tests?.status, "detected");
    assert.ok(tests?.evidence.some((entry) => entry.source.includes("*_test.go")));
    assert.ok(tests?.evidence.some((entry) => entry.detail.includes("Go package-local")));
  });
});

test("quality detection finds Go tests in non-Git directories without deep traversal", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await mkdir(join(directory, "internal", "db"), { recursive: true });
    await writeFile(join(directory, "internal", "db", "db_test.go"), "package db\n", "utf8");
    // Vendored copies must be skipped by the bounded walk.
    await mkdir(join(directory, "vendor", "lib"), { recursive: true });
    await writeFile(join(directory, "vendor", "lib", "lib_test.go"), "package lib\n", "utf8");

    const result = await detectQualityCapabilities(directory);
    const tests = statusOf(result, "tests");
    assert.equal(tests?.status, "detected");
    assert.ok(tests?.evidence.some((entry) => entry.detail.includes("internal/db/db_test.go")));
    assert.ok(tests?.evidence.every((entry) => !entry.detail.includes("vendor")));
  });
});

test("quality detection does not falsely detect tests for a Go module without *_test.go files", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await mkdir(join(directory, "internal", "db"), { recursive: true });
    await writeFile(join(directory, "internal", "db", "db.go"), "package db\n", "utf8");

    const result = await detectQualityCapabilities(directory);
    assert.equal(statusOf(result, "tests")?.status, "missing");
  });
});

test("quality detection does not detect tests when only gitignored Go tests exist", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await mkdir(join(directory, "internal", "db"), { recursive: true });
    await writeFile(join(directory, "internal", "db", "db_test.go"), "package db\n", "utf8");
    await writeFile(join(directory, ".gitignore"), "internal/db/db_test.go\n", "utf8");
    const git = await gitInit(directory);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    const result = await detectQualityCapabilities(directory);
    assert.equal(statusOf(result, "tests")?.status, "missing");
  });
});

test("quality detection keeps tracked Go tests and excludes gitignored ones", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await mkdir(join(directory, "internal", "db"), { recursive: true });
    await writeFile(join(directory, "internal", "db", "db_test.go"), "package db\n", "utf8");
    await mkdir(join(directory, "internal", "secret"), { recursive: true });
    await writeFile(join(directory, "internal", "secret", "secret_test.go"), "package secret\n", "utf8");
    await writeFile(join(directory, ".gitignore"), "internal/secret/\n", "utf8");
    const git = await gitInit(directory);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    const result = await detectQualityCapabilities(directory);
    const tests = statusOf(result, "tests");
    assert.equal(tests?.status, "detected");
    assert.ok(tests?.evidence.some((entry) => entry.detail.includes("internal/db/db_test.go")));
    assert.ok(tests?.evidence.every((entry) => !entry.detail.includes("secret_test.go")));
  });
});

test("quality detection counts nonignored untracked Go tests as repository content", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await mkdir(join(directory, "internal", "db"), { recursive: true });
    await writeFile(join(directory, "internal", "db", "db_test.go"), "package db\n", "utf8");
    // Initialized but never staged/committed: canonical inventory lists it via --others --exclude-standard.
    await gitInit(directory);

    const result = await detectQualityCapabilities(directory);
    assert.equal(statusOf(result, "tests")?.status, "detected");
  });
});

test("quality Go discovery excludes managed workspace subtrees with and without Git", async () => {
  for (const useGit of [false, true]) {
    await withTempDirectory(async (directory) => {
      await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
      await mkdir(join(directory, "internal", "db"), { recursive: true });
      await writeFile(join(directory, "internal", "db", "db_test.go"), "package db\n", "utf8");
      await mkdir(join(directory, ".apk-workspaces", "ws-1", "nested"), { recursive: true });
      await writeFile(join(directory, ".apk-workspaces", "ws-1", "nested", "workspace_test.go"), "package nested\n", "utf8");
      if (useGit) {
        const git = await gitInit(directory);
        await git("add", "--force", ".");
        await git("commit", "--quiet", "-m", "initial");
      }

      const result = await detectQualityCapabilities(directory);
      const tests = statusOf(result, "tests");
      assert.equal(tests?.status, "detected");
      assert.ok(tests?.evidence.some((entry) => entry.detail.includes("internal/db/db_test.go")));
      assert.ok(tests?.evidence.every((entry) => !entry.detail.includes(".apk-workspaces")), `useGit=${useGit}: workspace tests must stay hidden`);
    });
  }
});

test("repository scanning excludes the managed workspace base from broad discovery", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "README.md"), "root\n", "utf8");
    await mkdir(join(directory, ".apk-workspaces", "ws-1"), { recursive: true });
    await writeFile(join(directory, ".apk-workspaces", "ws-1", "package.json"), "{\"name\":\"nested\"}\n", "utf8");
    const scan = await scanRepository(directory);
    assert.equal(scan.topLevelDirectories.includes(".apk-workspaces"), false);
  });
});

test("quality detection ignores vendored Go test files", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await mkdir(join(directory, "vendor", "lib"), { recursive: true });
    await writeFile(join(directory, "vendor", "lib", "lib_test.go"), "package lib\n", "utf8");
    const git = await gitInit(directory);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    const result = await detectQualityCapabilities(directory);
    assert.equal(statusOf(result, "tests")?.status, "missing");
  });
});

test("quality detection detects Go tests alongside APK tooling package.json", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "go.mod"), "module example.com/db\n\ngo 1.22\n", "utf8");
    await writeFile(join(directory, "package.json"), JSON.stringify({
      name: "go-app-with-apk-tooling",
      devDependencies: { "agentic-project-kit": "git+https://example.invalid/AgenticProjectKit.git#v0.4.3" },
    }), "utf8");
    await mkdir(join(directory, "internal", "db"), { recursive: true });
    await writeFile(join(directory, "internal", "db", "db_test.go"), "package db\n", "utf8");
    const git = await gitInit(directory);
    await git("add", ".");
    await git("commit", "--quiet", "-m", "initial");

    const result = await detectQualityCapabilities(directory);
    assert.equal(statusOf(result, "tests")?.status, "detected");
  });
});

test("Python build-system detects declared PEP 517 backends independently from test/lint capability", async () => {
  for (const backend of ["setuptools.build_meta", "hatchling.build", "poetry.core.masonry.api", "flit_core.buildapi", "pdm.backend", "maturin"]) {
    await withTempDirectory(async (directory) => {
      await writeFile(join(directory, "pyproject.toml"), `[project]\nname = 'fixture'\n[build-system]\nrequires = [\n 'backend-package', # declaration only\n]\nbuild-backend = '${backend}'\n[tool.ruff]\n[tool.pytest.ini_options]\n`);
      const result = await detectQualityCapabilities(directory);
      assert.equal(statusOf(result, "build")?.status, "detected", backend);
      assert.ok(statusOf(result, "build")?.evidence.some((evidence) => evidence.source === "pyproject.toml" && evidence.detail.includes(backend) && evidence.detail.includes("unverified")));
      assert.equal(statusOf(result, "tests")?.status, "detected");
      assert.equal(statusOf(result, "lint")?.status, "detected");
    });
  }
});

test("Python build-system keeps absent, incomplete, malformed and unsupported declarations diagnostic-only", async () => {
  const declarations = [
    "", "[project]\nname = 'fixture'\n", "[build-system]\nrequires = ['setuptools']\n",
    "[build-system]\nbuild-backend = 'setuptools.build_meta'\n",
    "[build-system]\nbuild-backend = 'setuptools.build_meta\nrequires = []\n",
    "[build-system]\nbuild-backend = 'setuptools.build_meta'\nrequires = [\n",
    "[build-system]\nrequires = []\nbuild-backend = 'setuptools.build_meta'\nbuild-backend = 'maturin'\n",
    "[build-system]\nrequires = []\nbuild-backend = 'setuptools.build_meta'\n[build-system]\n",
    "[build-system]\nrequires = ['setuptools']\nbuild-backend = 'setuptools.build_meta'\ngarbage\n",
    "[build-system]\nrequires = 'setuptools'\nbuild-backend = 'setuptools.build_meta'\n",
    'description = """\n[build-system]\nrequires = []\nbuild-backend = "maturin"\n[tool.ruff]\n"""\n',
    '# [build-system]\n# build-backend = "maturin"\n',
  ];
  for (const text of declarations) {
    await withTempDirectory(async (directory) => {
      await writeFile(join(directory, "pyproject.toml"), text);
      const result = await detectQualityCapabilities(directory);
      assert.equal(statusOf(result, "build")?.status, "missing", text);
      assert.equal(statusOf(result, "lint")?.status, "missing", text);
    });
  }
});

test("Python build evidence is bounded and does not interpret backend-looking strings as tables", async () => {
  await withTempDirectory(async (directory) => {
    await writeFile(join(directory, "pyproject.toml"), '[project]\ndescription = """\n[build-system]\nrequires = []\nbuild-backend = "fake"\n"""\n[build-system]\nrequires = []\nbuild-backend = "maturin"\n');
    assert.equal(statusOf(await detectQualityCapabilities(directory), "build")?.status, "detected");
    await writeFile(join(directory, "pyproject.toml"), `${"#".repeat(256 * 1024)}\n[build-system]\nrequires=[]\nbuild-backend='maturin'\n`);
    const result = await detectQualityCapabilities(directory);
    assert.equal(statusOf(result, "build")?.status, "missing");
    assert.ok(result.diagnostics.some((message) => message.includes("256 KiB")));
  });
});
