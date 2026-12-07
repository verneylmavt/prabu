import { DatabaseSync, type SQLInputValue, type SQLOutputValue } from "node:sqlite";
import { createClient } from "@libsql/client/web";

type Row = Record<string, SQLOutputValue | ArrayBuffer>;
type Parameters = Array<string | number | bigint | null>;
type WriteResult = { lastInsertRowid?: number | bigint };

export interface Database {
  prepare(sql: string): {
    get(...args: Parameters): Promise<Row | undefined>;
    all(...args: Parameters): Promise<Row[]>;
    run(...args: Parameters): Promise<WriteResult>;
  };
  exec(sql: string): Promise<void>;
}

export interface Connection extends Database {
  transaction<T>(operation: (db: Database) => Promise<T>): Promise<T>;
  close(): void;
}

export function openLocalDatabase(filename: string): Connection {
  const connection = new DatabaseSync(filename);
  try {
    connection.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  } catch (error) {
    connection.close();
    throw error;
  }
  const db: Database = {
    prepare(sql) {
      const statement = connection.prepare(sql);
      return {
        get: async (...args: SQLInputValue[]) => statement.get(...args),
        all: async (...args: SQLInputValue[]) => statement.all(...args),
        run: async (...args: SQLInputValue[]) => statement.run(...args),
      };
    },
    async exec(sql) { connection.exec(sql); },
  };
  return {
    ...db,
    async transaction(operation) {
      connection.exec("BEGIN IMMEDIATE");
      try {
        const value = await operation(db);
        connection.exec("COMMIT");
        return value;
      } catch (error) {
        if (connection.isTransaction) connection.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => connection.close(),
  };
}

type SqlExecutor = Pick<ReturnType<typeof createClient>, "execute" | "executeMultiple">;

function remoteDatabase(executor: SqlExecutor): Database {
  return {
    prepare(sql) {
      const execute = (...args: Parameters) => executor.execute({ sql, args });
      return {
        get: async (...args) => (await execute(...args)).rows[0],
        all: async (...args) => (await execute(...args)).rows,
        run: execute,
      };
    },
    exec: (sql) => executor.executeMultiple(sql),
  };
}

export function openRemoteDatabase(url: string, authToken: string): Connection {
  const client = createClient({ url, authToken });
  return {
    ...remoteDatabase(client),
    async transaction(operation) {
      const transaction = await client.transaction("write");
      try {
        const value = await operation(remoteDatabase(transaction));
        await transaction.commit();
        return value;
      } catch (error) {
        if (!transaction.closed) await transaction.rollback().catch(() => undefined);
        throw error;
      } finally {
        transaction.close();
      }
    },
    close: () => client.close(),
  };
}
