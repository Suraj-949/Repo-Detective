import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, beforeEach, test } from "node:test";

// Set a deterministic provider key before the validated environment is loaded.
process.env.OPENROUTER_API_KEY ??= "sk-or-v1-test-key";
process.env.NODE_ENV = "test";

const { prisma } = await import("../src/config/database.js");
const { generateRepositoryGraph, getRepositoryGraph } = await import(
  "../src/services/graph/graph.service.js"
);
const { HttpError } = await import("../src/utils/http-error.js");

interface TestContext {
  userId: string;
  repositoryId: string;
  analysisId: string;
}

interface GraphDependencyCalls {
  readFile: string[];
  readConfig: string[];
}

const createdUserIds: string[] = [];
let context: TestContext;
let calls: GraphDependencyCalls;

const analysisDate = new Date("2026-01-02T03:04:05.000Z");

async function createUserRepository(): Promise<TestContext> {
  const suffix = randomUUID();
  const user = await prisma.user.create({
    data: { githubId: `graph-${suffix}`, login: `graph-${suffix}` },
  });
  createdUserIds.push(user.id);

  const repository = await prisma.repository.create({
    data: {
      ownerUserId: user.id,
      name: `repo-${suffix}`,
      fullName: `graph-${suffix}/repo`,
      url: `https://github.com/graph-${suffix}/repo`,
      defaultBranch: "main",
      status: "COMPLETED",
      lastCommitSha: "commit-a",
    },
  });

  const analysis = await prisma.repositoryAnalysis.create({
    data: {
      repositoryId: repository.id,
      status: "COMPLETED",
      summary: "Graph fixture",
      techStack: [],
      languages: [],
      totalFiles: 3,
      totalDirectories: 1,
      analyzedAt: analysisDate,
    },
  });

  return { userId: user.id, repositoryId: repository.id, analysisId: analysis.id };
}

async function seedFiles(target: TestContext): Promise<void> {
  const files = [
    { path: "src/main.ts", content: 'import { helper } from "./helper";\nhelper;\n' },
    { path: "src/helper.ts", content: "export const helper = 1;\n" },
    { path: "src/helper.test.ts", content: 'import { helper } from "./helper";\nhelper;\n' },
    { path: "package.json", content: '{"name":"fixture"}\n' },
  ];

  await prisma.repositoryFile.createMany({
    data: files.map((file) => ({
      analysisId: target.analysisId,
      path: file.path,
      name: file.path.split("/").pop() ?? file.path,
      type: "FILE" as const,
      size: file.content.length,
      content: file.content,
      language: file.path.endsWith(".json") ? "JSON" : "TypeScript",
    })),
  });
}

function dependencies(): {
  readFile: (path: string) => Promise<string | null>;
  readConfig: (path: string) => Promise<string | null>;
} {
  return {
    readFile: async (path) => {
      calls.readFile.push(path);
      return null;
    },
    readConfig: async (path) => {
      calls.readConfig.push(path);
      return null;
    },
  };
}

async function generate(options = { includeTests: true }) {
  const repository = await prisma.repository.findUniqueOrThrow({
    where: { id: context.repositoryId },
  });
  return generateRepositoryGraph(
    {
      repository,
      analysis: { id: context.analysisId, analyzedAt: analysisDate },
      options,
    },
    dependencies(),
  );
}

beforeEach(async () => {
  context = await createUserRepository();
  await seedFiles(context);
  calls = { readFile: [], readConfig: [] };
});

afterEach(async () => {
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    createdUserIds.length = 0;
  }
});

after(async () => {
  await prisma.$disconnect();
});

test("a graph is built from stored content and cached afterwards", async () => {
  const first = await generate();

  assert.equal(first.cacheStatus, "generated");
  assert.equal(first.version, "commit-a");
  assert.ok(first.repository.fullName.endsWith("/repo"));
  assert.equal(first.repository.branch, "main");
  assert.equal(first.analysisId, context.analysisId);
  assert.equal(first.stats.files, 3);
  assert.equal(first.stats.dependencies, 2);

  const helper = first.nodes.find((node) => node.path === "src/helper.ts");
  assert.ok(helper);
  assert.equal(helper.importCount, 2);
  assert.equal(helper.contentAvailable, true);

  const main = first.nodes.find((node) => node.path === "src/main.ts");
  assert.equal(main?.isLikelyEntryPoint, true);

  const cached = await prisma.repositoryGraphCache.count({
    where: { repositoryId: context.repositoryId },
  });
  assert.equal(cached, 1);

  const second = await generate();
  assert.equal(second.cacheStatus, "hit");
  assert.deepEqual(
    second.nodes.map((node) => node.path),
    first.nodes.map((node) => node.path),
  );

  // Stored content means no GitHub reads were required on the first build.
  assert.deepEqual(calls.readFile, []);
});

test("a new commit invalidates the cached graph", async () => {
  await generate();

  await prisma.repository.update({
    where: { id: context.repositoryId },
    data: { lastCommitSha: "commit-b" },
  });

  const refreshed = await generate();
  assert.equal(refreshed.cacheStatus, "generated");
  assert.equal(refreshed.version, "commit-b");

  const rows = await prisma.repositoryGraphCache.findMany({
    where: { repositoryId: context.repositoryId },
    select: { version: true, cacheKey: true },
  });
  assert.ok(rows.some((row) => row.version === "commit-b"));

  // The stale key is never served again; a repeat request for the new commit
  // is a cache hit.
  const repeat = await generate();
  assert.equal(repeat.cacheStatus, "hit");
  assert.equal(repeat.version, "commit-b");
});

test("options are part of the cache key", async () => {
  const withTests = await generate({ includeTests: true });
  const withoutTests = await generate({ includeTests: false });

  assert.equal(withTests.stats.files, 3);
  assert.equal(withoutTests.stats.files, 2);
  assert.equal(withoutTests.cacheStatus, "generated");
  assert.equal(withoutTests.options.includeTests, false);

  const rows = await prisma.repositoryGraphCache.count({
    where: { repositoryId: context.repositoryId },
  });
  assert.equal(rows, 2);

  const repeat = await generate({ includeTests: false });
  assert.equal(repeat.cacheStatus, "hit");
});

test("missing content is fetched once and persisted", async () => {
  await prisma.repositoryFile.updateMany({
    where: { analysisId: context.analysisId, path: "src/helper.ts" },
    data: { content: null },
  });

  const deps = dependencies();
  deps.readFile = async (path) => {
    calls.readFile.push(path);
    return path === "src/helper.ts" ? "export const helper = 1;\n" : null;
  };

  const repository = await prisma.repository.findUniqueOrThrow({
    where: { id: context.repositoryId },
  });

  const first = await generateRepositoryGraph(
    { repository, analysis: { id: context.analysisId, analyzedAt: analysisDate }, options: { includeTests: true } },
    deps,
  );

  assert.deepEqual(calls.readFile, ["src/helper.ts"]);
  assert.equal(first.stats.filesWithoutContent, 0);

  const persisted = await prisma.repositoryFile.findUniqueOrThrow({
    where: { analysisId_path: { analysisId: context.analysisId, path: "src/helper.ts" } },
    select: { content: true },
  });
  assert.equal(persisted.content, "export const helper = 1;\n");
});

test("an unreadable file is reported without failing the build", async () => {
  await prisma.repositoryFile.updateMany({
    where: { analysisId: context.analysisId, path: "src/helper.ts" },
    data: { content: null, size: null },
  });

  const deps = dependencies();
  deps.readFile = async (path) => {
    calls.readFile.push(path);
    return null;
  };

  const repository = await prisma.repository.findUniqueOrThrow({
    where: { id: context.repositoryId },
  });

  const graph = await generateRepositoryGraph(
    { repository, analysis: { id: context.analysisId, analyzedAt: analysisDate }, options: { includeTests: true } },
    deps,
  );

  assert.equal(graph.stats.filesWithoutContent, 1);
  const helper = graph.nodes.find((node) => node.path === "src/helper.ts");
  assert.equal(helper?.contentAvailable, false);
});

test("another user's repository is not readable", async () => {
  await assert.rejects(
    () => getRepositoryGraph(context.userId, randomUUID(), {}),
    (error: unknown) => {
      assert.ok(error instanceof HttpError);
      assert.equal(error.statusCode, 404);
      assert.equal(error.code, "REPOSITORY_NOT_FOUND");
      return true;
    },
  );
});

test("a repository owned by a different user is not readable", async () => {
  const other = await createUserRepository();

  await assert.rejects(
    () => getRepositoryGraph(other.userId, context.repositoryId, {}),
    (error: unknown) => {
      assert.ok(error instanceof HttpError);
      assert.equal(error.code, "REPOSITORY_NOT_FOUND");
      return true;
    },
  );
});
