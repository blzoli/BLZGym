// Expose the Expo SQLite methods used by database.ts over real SQLite connections.
const { DatabaseSync } = require('node:sqlite');
const { resolve } = require('node:path');

function positionalParams(params) {
  return Array.isArray(params[0]) ? params[0] : params;
}

async function openDatabaseAsync(name, options, directory) {
  const databasePath = resolve(directory, name).replaceAll('\\', '/');
  // Expo leaves foreign-key enforcement to the connection's PRAGMA. The app
  // sets it on both the primary connection and its dedicated transactions.
  const connection = new DatabaseSync(databasePath, { enableForeignKeyConstraints: false });
  return {
    databasePath,
    options,
    async execAsync(sql) {
      connection.exec(sql);
    },
    async runAsync(sql, ...params) {
      const { changes, lastInsertRowid } = connection.prepare(sql).run(...positionalParams(params));
      return { changes, lastInsertRowId: lastInsertRowid };
    },
    async getFirstAsync(sql, ...params) {
      const row = connection.prepare(sql).get(...positionalParams(params));
      return row ? { ...row } : null;
    },
    async getAllAsync(sql, ...params) {
      return connection.prepare(sql).all(...positionalParams(params)).map((row) => ({ ...row }));
    },
    async *getEachAsync(sql, ...params) {
      for (const row of connection.prepare(sql).iterate(...positionalParams(params))) yield { ...row };
    },
    async closeAsync() {
      connection.close();
    },
  };
}

module.exports = { openDatabaseAsync };
