import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { StateStore } from "./state-store.js";
import type { TakeoverController } from "./takeover-controller.js";
import type { PublicState, RuntimeStatus } from "./types.js";
import type { WhatsAppBot } from "./whatsapp-bot.js";

type ServerSnapshot = {
  state: PublicState;
  runtime: RuntimeStatus;
};

export class AdminServer {
  private server?: ReturnType<typeof createServer>;
  private sockets?: WebSocketServer;
  private readonly websocketClients = new Set<WebSocket>();

  constructor(
    private readonly store: StateStore,
    private readonly takeover: TakeoverController,
    private readonly bot: WhatsAppBot,
    private readonly config: AppConfig,
  ) {}

  async start() {
    const app = express();
    app.disable("x-powered-by");
    app.use(express.json({ limit: "16kb" }));
    app.get("/health", (_request, response) => {
      response.json({ ok: true, whatsappConnected: this.bot.getStatus().connected });
    });

    app.use("/api", this.authenticate);
    app.get("/api/state", (_request, response) => response.json(this.snapshot()));
    app.post("/api/takeover", async (request, response) => {
      const { enabled } = z.object({ enabled: z.boolean() }).parse(request.body);
      if (enabled) await this.takeover.activateAll();
      else await this.takeover.pauseAll();
      response.json(this.snapshot());
    });
    app.post("/api/chats/:jid", async (request, response) => {
      const jid = request.params.jid;
      const { enabled } = z.object({ enabled: z.boolean() }).parse(request.body);
      if (!requestIsJid(jid)) {
        response.status(400).json({ error: "Invalid WhatsApp JID" });
        return;
      }
      if (enabled) await this.takeover.resumeChat(jid);
      else await this.takeover.pauseChat(jid);
      response.json(this.snapshot());
    });

    app.use(express.static(path.resolve("public"), { extensions: ["html"] }));
    app.use(
      (
        error: unknown,
        _request: Request,
        response: Response,
        _next: NextFunction,
      ) => {
        if (error instanceof z.ZodError) {
          response.status(400).json({ error: "Invalid request body", issues: error.issues });
          return;
        }
        response.status(500).json({ error: "Internal server error" });
      },
    );

    const server = createServer(app);
    const sockets = new WebSocketServer({ server, path: "/ws" });
    this.server = server;
    this.sockets = sockets;

    sockets.on("connection", (socket, request) => {
      const url = new URL(request.url ?? "/ws", `http://${request.headers.host}`);
      const token = url.searchParams.get("token") ?? "";
      if (!this.validToken(token)) {
        socket.close(1008, "Unauthorized");
        return;
      }
      this.websocketClients.add(socket);
      socket.send(JSON.stringify(this.snapshot()));
      socket.once("close", () => this.websocketClients.delete(socket));
    });

    this.store.subscribe(() => this.broadcast());
    this.bot.subscribeStatus(() => this.broadcast());

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(this.config.PORT, this.config.HOST, resolve);
    });
  }

  async stop() {
    for (const client of this.websocketClients) client.close(1001, "Server stopping");
    this.sockets?.close();
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }

  getAddress() {
    return `http://${this.config.HOST}:${this.config.PORT}`;
  }

  private readonly authenticate = (
    request: Request,
    response: Response,
    next: NextFunction,
  ) => {
    const token = request.header("x-admin-token") ?? "";
    if (!this.validToken(token)) {
      response.status(401).json({ error: "Unauthorized" });
      return;
    }
    next();
  };

  private validToken(candidate: string) {
    const expected = Buffer.from(this.config.ADMIN_TOKEN);
    const supplied = Buffer.from(candidate);
    return (
      expected.length === supplied.length &&
      timingSafeEqual(expected, supplied)
    );
  }

  private snapshot(): ServerSnapshot {
    return {
      state: this.takeover.publicState(),
      runtime: this.bot.getStatus(),
    };
  }

  private broadcast() {
    const payload = JSON.stringify(this.snapshot());
    for (const socket of this.websocketClients) {
      if (socket.readyState === socket.OPEN) socket.send(payload);
    }
  }
}

function requestIsJid(value: string) {
  return /^[A-Za-z0-9_.-]+@(s\.whatsapp\.net|lid|g\.us)$/.test(value);
}
