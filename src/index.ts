import pino from "pino";
import { AuthService } from "./auth-service.js";
import { Database } from "./database.js";
import { TenantEncryption } from "./encryption.js";
import { saasConfig } from "./saas-config.js";
import { SaasServer } from "./saas-server.js";
import { TenantRepository } from "./tenant-repository.js";
import { EmailService } from "./email-service.js";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

async function main() {
  const database = new Database(saasConfig);
  await database.migrate();
  const repository = new TenantRepository(database.pool);
  const encryption = new TenantEncryption(saasConfig.MASTER_ENCRYPTION_KEY);
  const auth = new AuthService(repository, saasConfig, new EmailService(saasConfig));
  const server = new SaasServer(repository, auth, encryption, saasConfig);
  await server.start();
  logger.info(
    { host: saasConfig.HOST, port: saasConfig.PORT },
    "WhatsApp AI Chat Bot started",
  );

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await Promise.allSettled([server.stop(), database.close()]);
    process.exit(0);
  };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
}

main().catch((error) => {
  logger.fatal(
    {
      error:
        error instanceof Error
          ? { name: error.name, message: error.message, stack: error.stack }
          : String(error),
    },
    "Application failed to start",
  );
  process.exitCode = 1;
});
