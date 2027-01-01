import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { generateAllowedRollNumbers, isValidAllowedRollNumber, isValidEmail, normalizeRollNumber } from './rollValidation.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORT = Number(process.env.PORT || 3001);

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'massbunk.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS students (
    roll_number TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    section TEXT NOT NULL CHECK (section IN ('B', 'C')),
    target_percentage INTEGER NOT NULL DEFAULT 85,
    last_working_day TEXT NOT NULL DEFAULT '2027-03-31',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    roll_number TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS attendance (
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
  );

  CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    roll_number TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS timetables (
    section TEXT PRIMARY KEY CHECK (section IN ('B', 'C')),
    data_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS day_submissions (
    roll_number TEXT NOT NULL,
    date_iso TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    PRIMARY KEY (roll_number, date_iso),
    FOREIGN KEY (roll_number) REFERENCES students(roll_number) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    token TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const ADMIN_EMAIL = (process.env.MASSBUNK_ADMIN_EMAIL || 'pvcharan975@gmail.com').toLowerCase();
const ADMIN_PASSWORD = process.env.MASSBUNK_ADMIN_PASSWORD || 'pvcharan12345PV';
const ALL_ALLOWED_ROLLS = generateAllowedRollNumbers();

// Per-IP rate limiter to block automated bot signups/logins
const authAttemptsByIp = new Map();
function checkRateLimit(req, limit = 20, windowMs = 15 * 60 * 1000) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  const now = Date.now();
  const recent = (authAttemptsByIp.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= limit) {
    return false;
  }
  recent.push(now);
  authAttemptsByIp.set(ip, recent);
  return true;
}

function safeCompareStrings(a, b) {
  const bufA = crypto.createHash('sha256').update(String(a)).digest();
  const bufB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

function getAuthenticatedAdmin(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const row = db.prepare('SELECT email FROM admin_sessions WHERE token = ?').get(token);
  return row ? { email: row.email, token } : null;
}

// Automatically align legacy default 2026-11-11 to the active timetable semester end (2027-03-31)
db.prepare("UPDATE students SET last_working_day = '2027-03-31' WHERE last_working_day = '2026-11-11'").run();
db.prepare('UPDATE students SET target_percentage = 85 WHERE target_percentage = 75').run();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function createSession(rollNumber) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  // Persistent session: never expires automatically unless user explicitly signs out
  const neverExpires = '9999-12-31T23:59:59.999Z';
  db.prepare(
    'INSERT INTO sessions (token, roll_number, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).run(token, rollNumber, now.toISOString(), neverExpires);
  return token;
}

function getAuthenticatedRoll(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const row = db
    .prepare('SELECT roll_number FROM sessions WHERE token = ?')
    .get(token);
  if (!row) return null;
  return { rollNumber: row.roll_number, token };
}

function buildStudentPayload(rollNumber) {
  const student = db
    .prepare(
      'SELECT roll_number, email, name, section, target_percentage, last_working_day, created_at FROM students WHERE roll_number = ?'
    )
    .get(rollNumber);
  if (!student) return null;

  const attRows = db
    .prepare(
      'SELECT date_iso, period_id, status, subject_code, abbr, subject_name, updated_at FROM attendance WHERE roll_number = ?'
    )
    .all(rollNumber);

  const attendance = {};
  for (const r of attRows) {
    attendance[`${r.date_iso}::${r.period_id}`] = {
      status: r.status,
      updatedAt: r.updated_at,
      subjectCode: r.subject_code,
      abbr: r.abbr,
      subjectName: r.subject_name,
    };
  }

  const feedbackRows = db
    .prepare(
      'SELECT id, roll_number, message, created_at FROM feedback WHERE roll_number = ? ORDER BY created_at DESC'
    )
    .all(rollNumber);

  const subRows = db
    .prepare('SELECT date_iso, submitted_at FROM day_submissions WHERE roll_number = ?')
    .all(rollNumber);
  const submissions = {};
  for (const s of subRows) {
    submissions[s.date_iso] = s.submitted_at;
  }

  return {
    profile: {
      rollNumber: student.roll_number,
      email: student.email,
      name: student.name,
      passwordHash: '', // Never expose password hash to client
      section: student.section,
      targetPercentage: student.target_percentage,
      lastWorkingDay: student.last_working_day,
      createdAt: student.created_at,
    },
    attendance,
    submissions,
    feedback: feedbackRows.map((f) => ({
      id: f.id,
      rollNumber: f.roll_number,
      message: f.message,
      createdAt: f.created_at,
    })),
  };
}

function sendJson(res, status, data, req) {
  const jsonStr = JSON.stringify(data);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  };
  if (req && String(req.headers['accept-encoding'] || '').includes('gzip') && jsonStr.length > 1024) {
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(status, headers);
    return res.end(zlib.gzipSync(jsonStr));
  }
  res.writeHead(status, headers);
  res.end(jsonStr);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function toLocalDateISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

// Real-time SSE clients keyed by rollNumber
const sseClients = new Map();

function broadcastStudentUpdate(rollNumber, eventType = 'store_updated') {
  const set = sseClients.get(rollNumber);
  if (!set) return;
  const payload = `event: ${eventType}\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`;
  for (const clientRes of set) {
    try {
      clientRes.write(payload);
    } catch {
      set.delete(clientRes);
    }
  }
}

function broadcastTimetableUpdate(section) {
  const payload = `event: timetable_updated\ndata: ${JSON.stringify({ section, ts: Date.now() })}\n\n`;
  for (const set of sseClients.values()) {
    for (const clientRes of set) {
      try {
        clientRes.write(payload);
      } catch {
        set.delete(clientRes);
      }
    }
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, database: 'sqlite', realtime: 'sse' }, req);
    }

    if (pathname === '/api/events' && req.method === 'GET') {
      const token = url.searchParams.get('token') || '';
      const row = token
        ? db.prepare('SELECT roll_number FROM sessions WHERE token = ?').get(token)
        : null;
      if (!row) {
        return sendJson(res, 401, { error: 'Unauthorized' }, req);
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ rollNumber: row.roll_number })}\n\n`);

      let set = sseClients.get(row.roll_number);
      if (!set) {
        set = new Set();
        sseClients.set(row.roll_number, set);
      }
      set.add(res);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        set.delete(res);
      });
      return;
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      if (!checkRateLimit(req, 15)) {
        return sendJson(res, 429, { error: 'Too many requests. Please try again later.' }, req);
      }
      const body = await readBody(req);
      // Reject automated bot submissions filling the hidden honeypot field
      if (body.website && String(body.website).trim() !== '') {
        return sendJson(res, 400, { error: 'Invalid registration submission.' }, req);
      }
      const roll = normalizeRollNumber(body.rollNumber);
      const email = String(body.email || '').trim().toLowerCase();
      const name = String(body.name || '').trim();
      const password = String(body.password || '');
      const section = body.section === 'C' ? 'C' : body.section === 'B' ? 'B' : null;

      if (!isValidAllowedRollNumber(roll)) {
        return sendJson(res, 400, {
          error: 'Roll number must be in 24HM1A3001–24HM1A30G7 or 25HM5A3001–25HM5A3011.',
        });
      }
      if (!isValidEmail(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid personal email address.' });
      }
      if (!name) {
        return sendJson(res, 400, { error: 'Full name is required.' });
      }
      if (password.length < 4) {
        return sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
      }
      if (!section) {
        return sendJson(res, 400, { error: 'Please select Section B or C.' });
      }

      const existingRoll = db
        .prepare('SELECT roll_number FROM students WHERE roll_number = ?')
        .get(roll);
      if (existingRoll) {
        return sendJson(res, 409, { error: `An account for ${roll} already exists. Please sign in.` });
      }

      const existingEmail = db
        .prepare('SELECT roll_number FROM students WHERE email = ?')
        .get(email);
      if (existingEmail) {
        return sendJson(res, 409, {
          error: `That email is already registered to roll number ${existingEmail.roll_number}.`,
        });
      }

      const passwordHash = hashPassword(password);
      db.prepare(
        'INSERT INTO students (roll_number, email, name, password_hash, section, target_percentage, last_working_day, created_at) VALUES (?, ?, ?, ?, ?, 85, ?, ?)'
      ).run(roll, email, name, passwordHash, section, '2027-03-31', new Date().toISOString());

      const token = createSession(roll);
      const store = buildStudentPayload(roll);
      return sendJson(res, 201, { token, store });
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      if (!checkRateLimit(req, 30)) {
        return sendJson(res, 429, { error: 'Too many login attempts. Please wait a few minutes.' }, req);
      }
      const body = await readBody(req);
      const roll = normalizeRollNumber(body.rollNumber);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (!isValidAllowedRollNumber(roll)) {
        return sendJson(res, 400, {
          error: 'Roll number must be in 24HM1A3001–24HM1A30G7 or 25HM5A3001–25HM5A3011.',
        });
      }

      const student = db
        .prepare('SELECT roll_number, email, password_hash FROM students WHERE roll_number = ?')
        .get(roll);
      if (!student) {
        return sendJson(res, 404, {
          error: `No account found for ${roll}. Switch to Register to create your account.`,
        });
      }
      if (student.email !== email) {
        return sendJson(res, 401, { error: 'Email does not match this student account.' });
      }
      if (!verifyPassword(password, student.password_hash)) {
        return sendJson(res, 401, { error: 'Incorrect password.' });
      }

      const token = createSession(roll);
      const store = buildStudentPayload(roll);
      return sendJson(res, 200, { token, store });
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const auth = getAuthenticatedRoll(req);
      if (auth) {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(auth.token);
      }
      return sendJson(res, 200, { ok: true }, req);
    }

    // Admin Auth & Overview Endpoints
    if (pathname === '/api/admin/login' && req.method === 'POST') {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!safeCompareStrings(email, ADMIN_EMAIL) || !safeCompareStrings(password, ADMIN_PASSWORD)) {
        return sendJson(res, 401, { error: 'Invalid admin email or password.' }, req);
      }
      const token = crypto.randomBytes(32).toString('hex');
      db.prepare('INSERT INTO admin_sessions (token, email, created_at) VALUES (?, ?, ?)').run(
        token,
        ADMIN_EMAIL,
        new Date().toISOString()
      );
      return sendJson(res, 200, { adminToken: token, email: ADMIN_EMAIL }, req);
    }

    if (pathname === '/api/admin/logout' && req.method === 'POST') {
      const admin = getAuthenticatedAdmin(req);
      if (admin) {
        db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(admin.token);
      }
      return sendJson(res, 200, { ok: true }, req);
    }

    if (pathname.startsWith('/api/admin/')) {
      const admin = getAuthenticatedAdmin(req);
      if (!admin) {
        return sendJson(res, 401, { error: 'Admin authorization required.' }, req);
      }

      if (pathname === '/api/admin/overview' && req.method === 'GET') {
        const students = db
          .prepare(
            'SELECT roll_number, email, name, password_hash, section, target_percentage, last_working_day, created_at FROM students'
          )
          .all();
        const attRows = db
          .prepare(
            'SELECT roll_number, date_iso, period_id, status, subject_code, abbr, subject_name, updated_at FROM attendance'
          )
          .all();
        const subAgg = db
          .prepare('SELECT roll_number, COUNT(*) AS submitted_days FROM day_submissions GROUP BY roll_number')
          .all();
        const ttRows = db.prepare('SELECT section, data_json FROM timetables').all();
        const feedbacks = db
          .prepare(
            'SELECT id, roll_number, message, created_at FROM feedback ORDER BY created_at DESC'
          )
          .all();

        const studentMap = new Map(students.map((s) => [s.roll_number, s]));
        const subMap = new Map(subAgg.map((s) => [s.roll_number, s.submitted_days]));
        const attByRoll = new Map();
        for (const r of attRows) {
          const map = attByRoll.get(r.roll_number) || {};
          map[`${r.date_iso}::${r.period_id}`] = {
            status: r.status,
            updatedAt: r.updated_at,
            subjectCode: r.subject_code,
            abbr: r.abbr,
            subjectName: r.subject_name,
          };
          attByRoll.set(r.roll_number, map);
        }

        const customTimetables = {};
        for (const row of ttRows) {
          try {
            customTimetables[row.section] = JSON.parse(row.data_json);
          } catch {
            // ignore
          }
        }

        const roster = ALL_ALLOWED_ROLLS.map((roll) => {
          const st = studentMap.get(roll);
          if (!st) {
            return {
              rollNumber: roll,
              registered: false,
              name: null,
              email: null,
              passwordStatus: null,
              section: null,
              targetPercentage: null,
              lastWorkingDay: null,
              createdAt: null,
              attendance: {},
              submittedDays: 0,
            };
          }
          return {
            rollNumber: roll,
            registered: true,
            name: st.name,
            email: st.email,
            passwordStatus: `Hashed (scrypt ${String(st.password_hash).slice(0, 8)}…)`,
            section: st.section,
            targetPercentage: st.target_percentage,
            lastWorkingDay: st.last_working_day,
            createdAt: st.created_at,
            attendance: attByRoll.get(roll) || {},
            submittedDays: Number(subMap.get(roll) || 0),
          };
        });

        return sendJson(
          res,
          200,
          {
            adminEmail: admin.email,
            totalAllowed: ALL_ALLOWED_ROLLS.length,
            registeredCount: students.length,
            unregisteredCount: ALL_ALLOWED_ROLLS.length - students.length,
            timetables: customTimetables,
            roster,
            feedbacks: feedbacks.map((f) => ({
              id: f.id,
              rollNumber: f.roll_number,
              message: f.message,
              createdAt: f.created_at,
            })),
          },
          req
        );
      }

      if (pathname === '/api/admin/reset-password' && req.method === 'POST') {
        const body = await readBody(req);
        const roll = normalizeRollNumber(body.rollNumber);
        const newPassword = String(body.newPassword || '');
        if (!isValidAllowedRollNumber(roll) || newPassword.length < 4) {
          return sendJson(res, 400, { error: 'Valid roll number and password (min 4 chars) required.' }, req);
        }
        const exists = db.prepare('SELECT roll_number FROM students WHERE roll_number = ?').get(roll);
        if (!exists) return sendJson(res, 404, { error: 'Student is not registered.' }, req);
        db.prepare('UPDATE students SET password_hash = ? WHERE roll_number = ?').run(
          hashPassword(newPassword),
          roll
        );
        return sendJson(res, 200, { ok: true }, req);
      }

      if (pathname.startsWith('/api/admin/student/') && req.method === 'DELETE') {
        const roll = normalizeRollNumber(pathname.split('/').pop());
        if (!isValidAllowedRollNumber(roll)) {
          return sendJson(res, 400, { error: 'Invalid roll number.' }, req);
        }
        db.prepare('DELETE FROM students WHERE roll_number = ?').run(roll);
        return sendJson(res, 200, { ok: true, deleted: roll }, req);
      }

      return sendJson(res, 404, { error: 'Admin endpoint not found.' }, req);
    }

    // Protected routes below
    if (pathname.startsWith('/api/')) {
      const auth = getAuthenticatedRoll(req);
      if (!auth) {
        return sendJson(res, 401, { error: 'Unauthorized. Please sign in.' });
      }

      if (pathname === '/api/me' && req.method === 'GET') {
        const store = buildStudentPayload(auth.rollNumber);
        if (!store) return sendJson(res, 404, { error: 'Student not found.' });
        return sendJson(res, 200, { store });
      }

      if (pathname === '/api/profile' && req.method === 'PATCH') {
        const body = await readBody(req);
        const current = db
          .prepare('SELECT name, section, target_percentage, last_working_day FROM students WHERE roll_number = ?')
          .get(auth.rollNumber);
        if (!current) return sendJson(res, 404, { error: 'Student not found.' });

        const nextName = body.name ? String(body.name).trim() : current.name;
        const nextSection = body.section === 'B' || body.section === 'C' ? body.section : current.section;
        const nextTarget =
          body.targetPercentage !== undefined
            ? Math.min(100, Math.max(1, Math.round(Number(body.targetPercentage) || 75)))
            : current.target_percentage;
        const nextLastDay = body.lastWorkingDay
          ? String(body.lastWorkingDay).slice(0, 10)
          : current.last_working_day;

        db.prepare(
          'UPDATE students SET name = ?, section = ?, target_percentage = ?, last_working_day = ? WHERE roll_number = ?'
        ).run(nextName, nextSection, nextTarget, nextLastDay, auth.rollNumber);

        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/attendance' && req.method === 'PUT') {
        const body = await readBody(req);
        const dateISO = String(body.dateISO || '').slice(0, 10);
        const periodId = String(body.periodId || '');
        const status = body.status;

        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || !periodId) {
          return sendJson(res, 400, { error: 'Invalid dateISO or periodId.' });
        }
        if (dateISO > toLocalDateISO()) {
          return sendJson(res, 400, { error: 'Future dates cannot be edited.' });
        }

        const existingSub = db
          .prepare('SELECT submitted_at FROM day_submissions WHERE roll_number = ? AND date_iso = ?')
          .get(auth.rollNumber, dateISO);
        if (existingSub) {
          return sendJson(res, 403, {
            error:
              dateISO < toLocalDateISO()
                ? 'Next day has started — submitted attendance for previous days is permanently locked.'
                : 'This day is already submitted. Click Undo Submit today before midnight to make changes.',
          });
        }

        if (status === 'present' || status === 'absent') {
          db.prepare(
            `INSERT INTO attendance (roll_number, date_iso, period_id, status, subject_code, abbr, subject_name, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(roll_number, date_iso, period_id) DO UPDATE SET
               status = excluded.status,
               subject_code = excluded.subject_code,
               abbr = excluded.abbr,
               subject_name = excluded.subject_name,
               updated_at = excluded.updated_at`
          ).run(
            auth.rollNumber,
            dateISO,
            periodId,
            status,
            String(body.subjectCode || ''),
            String(body.abbr || ''),
            String(body.subjectName || ''),
            new Date().toISOString()
          );
        } else {
          return sendJson(res, 400, { error: 'Invalid status. Only present or absent is allowed.' });
        }

        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/attendance/submit' && req.method === 'POST') {
        const body = await readBody(req);
        const dateISO = String(body.dateISO || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || dateISO > toLocalDateISO()) {
          return sendJson(res, 400, { error: 'Invalid dateISO for submission.' });
        }
        const already = db
          .prepare('SELECT submitted_at FROM day_submissions WHERE roll_number = ? AND date_iso = ?')
          .get(auth.rollNumber, dateISO);
        if (!already) {
          db.prepare(
            'INSERT INTO day_submissions (roll_number, date_iso, submitted_at) VALUES (?, ?, ?)'
          ).run(auth.rollNumber, dateISO, new Date().toISOString());
        }
        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/attendance/undo-submit' && req.method === 'POST') {
        const body = await readBody(req);
        const dateISO = String(body.dateISO || '').slice(0, 10);
        const existing = db
          .prepare('SELECT submitted_at FROM day_submissions WHERE roll_number = ? AND date_iso = ?')
          .get(auth.rollNumber, dateISO);
        if (!existing) {
          return sendJson(res, 404, { error: 'No submission found for this date.' });
        }
        if (dateISO < toLocalDateISO()) {
          return sendJson(res, 403, {
            error: 'Next day has started — submitted attendance is permanently locked.',
          });
        }
        db.prepare('DELETE FROM day_submissions WHERE roll_number = ? AND date_iso = ?').run(
          auth.rollNumber,
          dateISO
        );
        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/feedback' && req.method === 'POST') {
        const body = await readBody(req);
        const msg = String(body.message || '').trim().slice(0, 500);
        if (!msg) return sendJson(res, 400, { error: 'Feedback message cannot be empty.' });
        const id = `fb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        db.prepare(
          'INSERT INTO feedback (id, roll_number, message, created_at) VALUES (?, ?, ?, ?)'
        ).run(id, auth.rollNumber, msg, new Date().toISOString());
        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 201, { store: buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname.startsWith('/api/timetables/')) {
        const parts = pathname.split('/').filter(Boolean); // ['api', 'timetables', 'B', ('reset')]
        const sec = parts[2] === 'B' || parts[2] === 'C' ? parts[2] : null;
        if (!sec) return sendJson(res, 400, { error: 'Invalid section.' });

        if (parts.length === 3 && req.method === 'GET') {
          const row = db.prepare('SELECT data_json FROM timetables WHERE section = ?').get(sec);
          return sendJson(res, 200, { timetable: row ? JSON.parse(row.data_json) : null });
        }

        if (parts.length === 3 && req.method === 'PUT') {
          const body = await readBody(req);
          if (!body.timetable || !body.timetable.days) {
            return sendJson(res, 400, { error: 'Invalid timetable payload.' });
          }
          const tt = { ...body.timetable, section: sec, lastUpdatedAt: new Date().toISOString() };
          db.prepare(
            `INSERT INTO timetables (section, data_json, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(section) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
          ).run(sec, JSON.stringify(tt), new Date().toISOString());
          broadcastTimetableUpdate(sec);
          return sendJson(res, 200, { timetable: tt }, req);
        }

        if (parts.length === 4 && parts[3] === 'reset' && req.method === 'POST') {
          db.prepare('DELETE FROM timetables WHERE section = ?').run(sec);
          broadcastTimetableUpdate(sec);
          return sendJson(res, 200, { reset: true }, req);
        }
      }

      return sendJson(res, 404, { error: 'API endpoint not found.' });
    }

    // Serve static dist/ files in production
    if (fs.existsSync(DIST_DIR)) {
      const safePath = pathname === '/' ? '/index.html' : pathname;
      const fullPath = path.join(DIST_DIR, safePath);
      if (fullPath.startsWith(DIST_DIR) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath);
        const isAsset = safePath.startsWith('/assets/');
        const cacheHeader = isAsset ? 'public, max-age=31536000, immutable' : 'no-cache';
        const acceptGzip = String(req.headers['accept-encoding'] || '').includes('gzip');
        if (acceptGzip && (ext === '.js' || ext === '.css' || ext === '.html')) {
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': cacheHeader,
            'Content-Encoding': 'gzip',
          });
          return fs.createReadStream(fullPath).pipe(zlib.createGzip()).pipe(res);
        }
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': cacheHeader,
        });
        return fs.createReadStream(fullPath).pipe(res);
      }
      const indexHtml = path.join(DIST_DIR, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return fs.createReadStream(indexHtml).pipe(res);
      }
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    return sendJson(res, 500, { error: err?.message || 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`MassBunk API server listening on http://localhost:${PORT}`);
});
