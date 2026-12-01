import { readFile } from 'node:fs/promises';
import pg from 'pg';
import type { PoolClient } from 'pg';
import { buildDb } from './seed.ts';
import type { Db } from './store.ts';

export interface PostgresStore {
  getDb(): Promise<Db>;
  updateDb<T>(change: (db: Db) => T, audio?: { file: string; path: string }): Promise<T>;
  resetArchive(now: Date): Promise<void>;
  openRecording(file: string): Promise<{ bytes: Buffer } | null>;
}

export function createPostgresStore(connectionString: string): PostgresStore {
  const pool = new pg.Pool({ connectionString });
  pool.on('error', (error) => console.error(error));
  let initialized: Promise<void> | undefined;

  async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      client.release(discard);
    }
  }

  function init(): Promise<void> {
    initialized ??= transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock($1, $2)', [22470601, 1]);
      await client.query(`CREATE TABLE IF NOT EXISTS ghostmile_archive (
        id integer PRIMARY KEY CHECK (id = 1),
        data jsonb NOT NULL
      )`);
      await client.query(`CREATE TABLE IF NOT EXISTS ghostmile_recordings (
        file text PRIMARY KEY,
        bytes bytea NOT NULL
      )`);
      const existing = await client.query('SELECT 1 FROM ghostmile_archive WHERE id = 1');
      if (!existing.rowCount) {
        await client.query('INSERT INTO ghostmile_archive (id, data) VALUES (1, $1) ON CONFLICT DO NOTHING', [buildDb(new Date())]);
      }
    }).catch((error) => {
      initialized = undefined;
      throw error;
    });
    return initialized;
  }

  return {
    async getDb(): Promise<Db> {
      await init();
      const { rows } = await pool.query<{ data: Db }>('SELECT data FROM ghostmile_archive WHERE id = 1');
      return rows[0]!.data;
    },

    async updateDb<T>(change: (db: Db) => T, audio?: { file: string; path: string }): Promise<T> {
      await init();
      const bytes = audio && await readFile(audio.path);
      return transaction(async (client) => {
        const { rows } = await client.query<{ data: Db }>('SELECT data FROM ghostmile_archive WHERE id = 1 FOR UPDATE');
        const db = rows[0]!.data;
        const result = change(db);
        if (audio) {
          await client.query('INSERT INTO ghostmile_recordings (file, bytes) VALUES ($1, $2)', [audio.file, bytes]);
        }
        await client.query('UPDATE ghostmile_archive SET data = $1 WHERE id = 1', [db]);
        return result;
      });
    },

    async resetArchive(now: Date): Promise<void> {
      await init();
      const db = buildDb(now);
      await transaction(async (client) => {
        // Lock the archive row before touching recordings, just as updateDb does.
        await client.query('UPDATE ghostmile_archive SET data = $1 WHERE id = 1', [db]);
        await client.query('DELETE FROM ghostmile_recordings');
      });
    },

    async openRecording(file: string): Promise<{ bytes: Buffer } | null> {
      await init();
      const { rows } = await pool.query<{ bytes: Buffer }>('SELECT bytes FROM ghostmile_recordings WHERE file = $1', [file]);
      return rows[0] ?? null;
    },
  };
}
