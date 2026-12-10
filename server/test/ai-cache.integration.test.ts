import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, beforeEach, test } from "node:test";
import type { AiChatInput } from "../src/validators/ai.validator.js";

// Set a deterministic provider key before the validated environment is loaded.
process.env.OPENROUTER_API_KEY ??= "sk-or-v1-test-key";
process.env.NODE_ENV = "test";

const { prisma } = await import("../src/config/database.js");
const { env } = await import("../src/config/env.js");
const { chatWithAi } = await import("../src/services/ai.service.js");
const { cleanupAiCache } = await import("../src/services/ai-cache-maintenance.service.js");
const { getLatestCommit } = await import("../src/services/github.service.js");
const { encryptOpenRouterKey } = await import("../src/services/ai-key-crypto.service.js");

interface TestContext {
  userId: string;
  repositoryId: string;
  analysisId: string;
}

const originalFetch = globalThis.fetch;
const createdUserIds: string[] = [];
let context: TestContext;
let fetchCalls = 0;
let fetchImpl: (input: string, init?: RequestInit) => Promise<Response> = () =>
  Promise.resolve(providerResponse("resp-default", "openai/gpt-4o-mini", "Default answer"));

function providerResponse(id: string, model: string, content: string): Response {
  return new Response(
    JSON.stringify({
      id,
      model,
      choices: [{ message: { role: "assistant", content } }],
      usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function installFetchStub(): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls += 1;
    return fetchImpl(String(input), init);
  }) as typeof fetch;
}

function inputFor(
  target: TestContext,
  overrides: Partial<AiChatInput> = {},
): AiChatInput {
  return {
    repositoryId: target.repositoryId,
    messages: [{ role: "user", content: "Explain this repository." }],
    cacheKey: "test:summary",
    ...overrides,
  };
}

async function createUserRepository(): Promise<TestContext> {
  const suffix = randomUUID();
  const user = await prisma.user.create({
    data: {
      githubId: `test-${suffix}`,
      login: `test-${suffix}`,
    },
  });
  createdUserIds.push(user.id);

  const repository = await prisma.repository.create({
    data: {
      ownerUserId: user.id,
      name: `repo-${suffix}`,
      fullName: `test-${suffix}/repo`,
      url: `https://github.com/test-${suffix}/repo`,
      status: "COMPLETED",
      lastCommitSha: "commit-a",
    },
  });

  const analysis = await prisma.repositoryAnalysis.create({
    data: {
      repositoryId: repository.id,
      status: "COMPLETED",
      summary: "Base summary",
      techStack: [],
      languages: [],
      totalFiles: 1,
      totalDirectories: 0,
      analyzedAt: new Date(),
    },
  });

  return {
    userId: user.id,
    repositoryId: repository.id,
    analysisId: analysis.id,
  };
}

beforeEach(async () => {
  context = await createUserRepository();
  fetchCalls = 0;
  fetchImpl = () =>
    Promise.resolve(providerResponse("resp-default", "openai/gpt-4o-mini", "Default answer"));
  installFetchStub();
});

afterEach(async () => {
  globalThis.fetch = originalFetch;

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    createdUserIds.length = 0;
  }
});

after(async () => {
  await prisma.$disconnect();
});

test("a cache miss calls the provider and a matching hit does not", async () => {
  const first = await chatWithAi(context.userId, inputFor(context));

  assert.equal(first.cacheStatus, "fresh");
  assert.equal(first.cached, false);
  assert.equal(first.usage?.totalTokens, 30);
  assert.equal(fetchCalls, 1);

  const second = await chatWithAi(context.userId, inputFor(context));

  assert.equal(second.cacheStatus, "hit");
  assert.equal(second.cached, true);
  assert.equal(second.content, "Default answer");
  assert.equal(second.usage, null);
  assert.equal(fetchCalls, 1);
});

test("a new commit invalidates an existing explanation", async () => {
  await chatWithAi(context.userId, inputFor(context));

  await prisma.repository.update({
    where: { id: context.repositoryId },
    data: { lastCommitSha: "commit-b" },
  });

  const regenerated = await chatWithAi(context.userId, inputFor(context));

  assert.equal(regenerated.cacheStatus, "regenerated");
  assert.equal(fetchCalls, 2);
});

test("a material analysis change invalidates an existing explanation", async () => {
  await chatWithAi(context.userId, inputFor(context));

  await prisma.repositoryAnalysis.update({
    where: { id: context.analysisId },
    data: { summary: "A materially different summary." },
  });

  const regenerated = await chatWithAi(context.userId, inputFor(context));

  assert.equal(regenerated.cacheStatus, "regenerated");
  assert.equal(fetchCalls, 2);
});

test("re-running analysis without material changes keeps the cache hit", async () => {
  await chatWithAi(context.userId, inputFor(context));

  await prisma.repositoryAnalysis.create({
    data: {
      repositoryId: context.repositoryId,
      status: "COMPLETED",
      summary: "Base summary",
      techStack: [],
      languages: [],
      totalFiles: 1,
      totalDirectories: 0,
      analyzedAt: new Date(Date.now() + 1_000),
    },
  });

  const hit = await chatWithAi(context.userId, inputFor(context));

  assert.equal(hit.cacheStatus, "hit");
  assert.equal(fetchCalls, 1);
});

test("a different question cannot reuse another question's answer", async () => {
  fetchImpl = () =>
    Promise.resolve(
      providerResponse(`resp-${fetchCalls}`, "openai/gpt-4o-mini", `Answer ${fetchCalls}`),
    );

  const first = await chatWithAi(
    context.userId,
    inputFor(context, { messages: [{ role: "user", content: "Question A" }] }),
  );
  const second = await chatWithAi(
    context.userId,
    inputFor(context, { messages: [{ role: "user", content: "Question B" }] }),
  );

  assert.equal(first.cacheStatus, "fresh");
  assert.equal(second.cacheStatus, "regenerated");
  assert.notEqual(first.content, second.content);
  assert.equal(fetchCalls, 2);
});

test("cache entries are isolated per user and repository", async () => {
  const other = await createUserRepository();
  fetchImpl = () =>
    Promise.resolve(
      providerResponse(`resp-${fetchCalls}`, "openai/gpt-4o-mini", `Answer ${fetchCalls}`),
    );

  const first = await chatWithAi(context.userId, inputFor(context));
  const second = await chatWithAi(other.userId, inputFor(other));

  assert.equal(first.cacheStatus, "fresh");
  assert.equal(second.cacheStatus, "fresh");
  assert.equal(fetchCalls, 2);

  await assert.rejects(
    () => chatWithAi(other.userId, inputFor(context)),
    (error: unknown) =>
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "REPOSITORY_NOT_FOUND",
  );
});

test("expired entries are not served as cache hits", async () => {
  await chatWithAi(context.userId, inputFor(context));

  await prisma.aiExplanation.updateMany({
    where: {
      userId: context.userId,
      repositoryId: context.repositoryId,
      cacheKey: "test:summary",
    },
    data: { lastAccessedAt: new Date("2000-01-01T00:00:00.000Z") },
  });

  const regenerated = await chatWithAi(context.userId, inputFor(context));

  assert.equal(regenerated.cacheStatus, "regenerated");
  assert.equal(fetchCalls, 2);
});

test(
  "concurrent identical requests trigger only one provider call",
  { timeout: 15_000 },
  async () => {
    fetchImpl = async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return providerResponse(
        `resp-${fetchCalls}`,
        "openai/gpt-4o-mini",
        `Answer ${fetchCalls}`,
      );
    };

    const [first, second] = await Promise.all([
      chatWithAi(context.userId, inputFor(context, { cacheKey: "test:concurrent" })),
      chatWithAi(context.userId, inputFor(context, { cacheKey: "test:concurrent" })),
    ]);

    assert.equal(fetchCalls, 1);
    assert.deepEqual(
      [first.cacheStatus, second.cacheStatus].sort(),
      ["fresh", "hit"],
    );
  },
);

test("a provider failure releases the lock and stores nothing", async () => {
  fetchImpl = () =>
    Promise.resolve(
      new Response(JSON.stringify({ error: { message: "provider down" } }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
    );

  await assert.rejects(
    () => chatWithAi(context.userId, inputFor(context, { cacheKey: "test:failure" })),
    (error: unknown) =>
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "OPENROUTER_ERROR",
  );

  const stored = await prisma.aiExplanation.findUnique({
    where: {
      userId_repositoryId_cacheKey: {
        userId: context.userId,
        repositoryId: context.repositoryId,
        cacheKey: "test:failure",
      },
    },
  });
  const locks = await prisma.aiExplanationLock.count({
    where: {
      userId: context.userId,
      repositoryId: context.repositoryId,
      cacheKey: "test:failure",
    },
  });

  assert.equal(stored, null);
  assert.equal(locks, 0);
});

test("changing the model regenerates the explanation", async (t) => {
  if (!env.GITHUB_TOKEN_ENCRYPTION_KEYS) {
    t.skip("The encryption key ring is not configured.");
    return;
  }

  await prisma.userAiCredential.create({
    data: {
      userId: context.userId,
      provider: "openrouter",
      keyCiphertext: encryptOpenRouterKey(context.userId, "sk-or-v1-test-user-key"),
      keyHint: "sk-or-v1…test",
    },
  });

  const first = await chatWithAi(
    context.userId,
    inputFor(context, { model: "openai/gpt-4o-mini" }),
  );
  const second = await chatWithAi(
    context.userId,
    inputFor(context, { model: "openai/gpt-4o" }),
  );

  assert.equal(first.cacheStatus, "fresh");
  assert.equal(second.cacheStatus, "regenerated");
  assert.equal(fetchCalls, 2);
});

test("a GitHub commit request failure returns null instead of throwing", async () => {
  globalThis.fetch = (async () => {
    throw new Error("network down");
  }) as typeof fetch;

  const commit = await getLatestCommit("owner", "repo", "main", "token");

  assert.equal(commit, null);
});

test("cleanup removes abandoned explanations and expired locks only", async () => {
  await chatWithAi(context.userId, inputFor(context));

  await prisma.aiExplanation.updateMany({
    where: { userId: context.userId, cacheKey: "test:summary" },
    data: { lastAccessedAt: new Date("2000-01-01T00:00:00.000Z") },
  });

  await prisma.aiExplanationLock.create({
    data: {
      userId: context.userId,
      repositoryId: context.repositoryId,
      cacheKey: "test:abandoned",
      version: "v1",
      expiresAt: new Date("2000-01-01T00:00:00.000Z"),
    },
  });

  const result = await cleanupAiCache();

  assert.ok(result.explanations >= 1);
  assert.ok(result.locks >= 1);
  assert.equal(
    await prisma.aiExplanation.count({
      where: { userId: context.userId, cacheKey: "test:summary" },
    }),
    0,
  );
  assert.equal(
    await prisma.aiExplanationLock.count({
      where: { userId: context.userId, cacheKey: "test:abandoned" },
    }),
    0,
  );
});
