import { createServer } from "node:http";
import app from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import {
  startAiCacheMaintenance,
  stopAiCacheMaintenance,
} from "./services/ai-cache-maintenance.service.js";

async function bootstrap(): Promise<void> {
  await connectDatabase();
  startAiCacheMaintenance();

  const server = createServer(app);

  server.listen(env.PORT, () => {
    console.log(`Repo Detective API listening on http://localhost:${env.PORT}`);
    console.log(`Environment: ${env.NODE_ENV}`);
  });

  let shuttingDown = false;

  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}. Shutting down gracefully...`);
    stopAiCacheMaintenance();

    const forceExitTimer = setTimeout(() => {
      console.error("Graceful shutdown timed out. Forcing exit.");
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    server.close((serverError) => {
      void (async () => {
        try {
          await disconnectDatabase();
        } catch (error) {
          console.error(
            "Failed to disconnect Prisma:",
            error instanceof Error ? error.message : error,
          );
        }

        if (serverError) {
          console.error("HTTP server close error:", serverError.message);
          process.exit(1);
        }

        process.exit(0);
      })();
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  process.on("unhandledRejection", (reason) => {
    console.error(
      "Unhandled promise rejection:",
      reason instanceof Error ? reason.message : reason,
    );
  });

  process.on("uncaughtException", (error) => {
    console.error("Uncaught exception:", error.message);
    shutdown("uncaughtException");
  });
}

bootstrap().catch(async (error: unknown) => {
  console.error(
    "Failed to start Repo Detective API:",
    error instanceof Error ? error.message : error,
  );
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
