const session = require('express-session');

const SESSION_MAX_AGE = 8 * 60 * 60 * 1000;
const CLEANUP_INTERVAL = 15 * 60 * 1000;

class MySQLSessionStore extends session.Store {
  constructor(pool) {
    super();
    this.pool = pool;
    this.ready = this.pool.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        session_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
        expires BIGINT UNSIGNED NOT NULL,
        data MEDIUMTEXT NOT NULL,
        INDEX idx_sessions_expires (expires)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `).then(() => undefined);

    this.cleanupTimer = setInterval(() => {
      this.deleteExpired().catch((error) => this.emit('error', error));
    }, CLEANUP_INTERVAL);
    this.cleanupTimer.unref();
  }

  get(sessionId, callback) {
    this.ready
      .then(() => this.pool.execute(
        'SELECT data FROM sessions WHERE session_id = ? AND expires > ?',
        [sessionId, Date.now()]
      ))
      .then(([rows]) => {
        if (rows.length === 0) {
          callback(null, null);
          return;
        }

        callback(null, JSON.parse(rows[0].data));
      })
      .catch(callback);
  }

  set(sessionId, sessionData, callback) {
    const expires = sessionData.cookie?.expires
      ? new Date(sessionData.cookie.expires).getTime()
      : Date.now() + SESSION_MAX_AGE;

    this.ready
      .then(() => this.pool.execute(
        `INSERT INTO sessions (session_id, expires, data)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE expires = VALUES(expires), data = VALUES(data)`,
        [sessionId, expires, JSON.stringify(sessionData)]
      ))
      .then(() => callback?.(null))
      .catch((error) => callback ? callback(error) : this.emit('error', error));
  }

  touch(sessionId, sessionData, callback) {
    const expires = sessionData.cookie?.expires
      ? new Date(sessionData.cookie.expires).getTime()
      : Date.now() + SESSION_MAX_AGE;

    this.ready
      .then(() => this.pool.execute(
        'UPDATE sessions SET expires = ? WHERE session_id = ?',
        [expires, sessionId]
      ))
      .then(() => callback?.(null))
      .catch((error) => callback ? callback(error) : this.emit('error', error));
  }

  destroy(sessionId, callback) {
    this.ready
      .then(() => this.pool.execute('DELETE FROM sessions WHERE session_id = ?', [sessionId]))
      .then(() => callback?.(null))
      .catch((error) => callback ? callback(error) : this.emit('error', error));
  }

  async deleteExpired() {
    await this.ready;
    await this.pool.execute('DELETE FROM sessions WHERE expires <= ?', [Date.now()]);
  }

  close() {
    clearInterval(this.cleanupTimer);
  }
}

module.exports = MySQLSessionStore;
