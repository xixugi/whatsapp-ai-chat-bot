import pino from "pino";
import { config } from "./config.js";
import { AdminServer } from "./admin-server.js";
import { GeminiClient } from "./gemini-client.js";
import { StateStore } from "./state-store.js";
import { TakeoverController } from "./takeover-controller.js";
import { WhatsAppBot } from "./whatsapp-bot.js";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

async function main() {
  const store = await StateStore.load(
    config.STATE_FILE,
    config.DEFAULT_GLOBAL_AI,
  );
  const takeover = new TakeoverController(store, config);
  const gemini = new GeminiClient(config);
  const bot = new WhatsAppBot(store, takeover, gemini, config, logger);
  const admin = new AdminServer(store, takeover, bot, config);

  await admin.start();
  logger.info({ address: admin.getAddress() }, "Admin dashboard started");
  await bot.start();

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await Promise.allSettled([bot.stop(), admin.stop()]);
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
