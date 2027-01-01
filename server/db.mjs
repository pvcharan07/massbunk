import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS students (
    roll_number TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    section TEXT NOT NULL CHECK (section IN ('B', 'C')),
    target_percentage INTEGER NOT NULL DEFAULT 85,
    last_working_day TEXT NOT NULL DEFAULT '2027-03-31',
    messaging_blocked INTEGER NOT NULL DEFAULT 0,
    messaging_blocked_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    roll_number TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS attendance (
    roll_number TEXT NOT NULL,
    date_iso TEXT NOT NULL,
    period_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present', 'absent')),
    subject_code TEXT NOT NULL,
    abbr TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (roll_number, date_iso, period_id),
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    roll_number TEXT NOT NULL,
    message TEXT NOT NULL,
    admin_reply TEXT,
    admin_replied_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS admin_messages (
    id TEXT PRIMARY KEY,
    roll_number TEXT NOT NULL,
    feedback_id TEXT,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS timetables (
    section TEXT PRIMARY KEY CHECK (section IN ('B', 'C')),
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS day_submissions (
    roll_number TEXT NOT NULL,
    date_iso TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    PRIMARY KEY (roll_number, date_iso),
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (
    token TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
];

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

const connectionString = String(process.env.DATABASE_URL || '').trim();
let pool = null;
let sqliteDb = null;

export const db = {
  mode: connectionString ? 'postgres' : 'sqlite',

  async get(sql, ...params) {
    if (pool) {
      const res = await pool.query(toPgSql(sql), params);
      return res.rows[0];
    }
    return sqliteDb.prepare(sql).get(...params);
  },

  async all(sql, ...params) {
    if (pool) {
      const res = await pool.query(toPgSql(sql), params);
      return res.rows;
    }
    return sqliteDb.prepare(sql).all(...params);
  },

  async run(sql, ...params) {
    if (pool) {
      return pool.query(toPgSql(sql), params);
    }
    return sqliteDb.prepare(sql).run(...params);
  },
};

export async function initDb() {
  if (connectionString) {
    const isLocalDb = /localhost|127\.0\.0\.1/i.test(connectionString);
    pool = new pg.Pool({
      connectionString,
      ssl: isLocalDb ? false : { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
    });
    for (const stmt of SCHEMA_STATEMENTS) {
      await pool.query(stmt);
    }
    await pool.query('ALTER TABLE feedback ADD COLUMN IF NOT EXISTS admin_reply TEXT');
    await pool.query('ALTER TABLE feedback ADD COLUMN IF NOT EXISTS admin_replied_at TEXT');
    await pool.query(
      'ALTER TABLE students ADD COLUMN IF NOT EXISTS messaging_blocked INTEGER NOT NULL DEFAULT 0'
    );
    await pool.query('ALTER TABLE students ADD COLUMN IF NOT EXISTS messaging_blocked_at TEXT');
    await pool.query(
      "UPDATE students SET last_working_day = '2027-03-31' WHERE last_working_day = '2026-11-11'"
    );
    await pool.query('UPDATE students SET target_percentage = 85 WHERE target_percentage = 75');
    console.log('Connected to persistent PostgreSQL database (DATABASE_URL).');
    return;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  sqliteDb = new DatabaseSync(path.join(DATA_DIR, 'massbunk.db'));
  sqliteDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  for (const stmt of SCHEMA_STATEMENTS) {
    sqliteDb.exec(stmt);
  }
  const fbCols = sqliteDb.prepare('PRAGMA table_info(feedback)').all().map((c) => c.name);
  if (!fbCols.includes('admin_reply')) {
    sqliteDb.exec('ALTER TABLE feedback ADD COLUMN admin_reply TEXT');
  }
  if (!fbCols.includes('admin_replied_at')) {
    sqliteDb.exec('ALTER TABLE feedback ADD COLUMN admin_replied_at TEXT');
  }
  const stCols = sqliteDb.prepare('PRAGMA table_info(students)').all().map((c) => c.name);
  if (!stCols.includes('messaging_blocked')) {
    sqliteDb.exec('ALTER TABLE students ADD COLUMN messaging_blocked INTEGER NOT NULL DEFAULT 0');
  }
  if (!stCols.includes('messaging_blocked_at')) {
    sqliteDb.exec('ALTER TABLE students ADD COLUMN messaging_blocked_at TEXT');
  }
  sqliteDb
    .prepare("UPDATE students SET last_working_day = '2027-03-31' WHERE last_working_day = '2026-11-11'")
    .run();
  sqliteDb.prepare('UPDATE students SET target_percentage = 85 WHERE target_percentage = 75').run();
  console.log('Using local SQLite database at data/massbunk.db.');
}
