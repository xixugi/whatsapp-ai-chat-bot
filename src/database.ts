import { readFile } from "node:fs/promises";
import path from "node:path";
import { readdir } from "node:fs/promises";
import pg from "pg";
import type { SaasConfig } from "./saas-config.js";

const { Pool } = pg;

export class Database {
  readonly pool: pg.Pool;

  constructor(config: SaasConfig) {
    this.pool = new Pool({
      connectionString: config.DATABASE_URL,
      max: 20,
      idleTimeoutMillis: 30_000,
    });
    this.pool.on("error", (error) => {
      console.error("Unexpected PostgreSQL pool error", error);
    });
  }

  async migrate() {
    const migrationFiles = (await readdir(path.resolve("migrations")))
      .filter((file) => file.endsWith(".sql"))
      .sort();
    const migrations = await Promise.all(
      migrationFiles.map((file) =>
        readFile(path.resolve("migrations", file), "utf8"),
      ),
    );
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      for (const migration of migrations) await client.query(migration);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async close() {
    await this.pool.end();
  }
}
