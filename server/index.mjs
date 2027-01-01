import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { db, initDb } from './db.mjs';
import {
  generateAllowedRollNumbers,
  isValidAllowedRollNumber,
  isValidEmail,
  normalizeRollNumber,
} from './rollValidation.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORT = Number(process.env.PORT || 3001);

const ADMIN_EMAIL = (process.env.MASSBUNK_ADMIN_EMAIL || 'pvcharan975@gmail.com').toLowerCase();
const ADMIN_PASSWORD = process.env.MASSBUNK_ADMIN_PASSWORD || 'pvcharan12345PV';
const ALL_ALLOWED_ROLLS = generateAllowedRollNumbers();
const RESET_SECRET = crypto
  .createHash('sha256')
  .update(`massbunk_reset:${ADMIN_PASSWORD}:${process.env.DATABASE_URL || 'local'}`)
  .digest();

function createResetToken(roll, email) {
  const exp = Date.now() + 10 * 60 * 1000;
  const payload = `${roll}|${email}|${exp}`;
  const sig = crypto.createHmac('sha256', RESET_SECRET).update(payload).digest('hex');
  return `${exp}.${sig}`;
}

function verifyResetToken(token, roll, email) {
  const [expStr, sig] = String(token || '').split('.');
  const exp = Number(expStr);
  if (!exp || !sig || Date.now() > exp) return false;
  const payload = `${roll}|${email}|${exp}`;
  const expectedSig = crypto.createHmac('sha256', RESET_SECRET).update(payload).digest('hex');
  return sig.length === expectedSig.length && safeCompareStrings(sig, expectedSig);
}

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

async function getAuthenticatedAdmin(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const row = await db.get('SELECT email FROM admin_sessions WHERE token = ?', token);
  return row ? { email: row.email, token } : null;
}

const scryptAsync = promisify(crypto.scrypt);
const timetableCache = new Map();

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return `${salt}:${derived.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex) return false;
  const derived = await scryptAsync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

async function createSession(rollNumber) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  // Persistent session: never expires automatically unless user explicitly signs out
  const neverExpires = '9999-12-31T23:59:59.999Z';
  await db.run(
    'INSERT INTO sessions (token, roll_number, created_at, expires_at) VALUES (?, ?, ?, ?)',
    token,
    rollNumber,
    now.toISOString(),
    neverExpires
  );
  return token;
}

async function getAuthenticatedRoll(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const row = await db.get('SELECT roll_number FROM sessions WHERE token = ?', token);
  if (!row) return null;
  return { rollNumber: row.roll_number, token };
}

async function buildStudentPayload(rollNumber) {
  const student = await db.get(
    'SELECT roll_number, email, name, section, target_percentage, last_working_day, messaging_blocked, messaging_blocked_at, created_at FROM students WHERE roll_number = ?',
    rollNumber
  );
  if (!student) return null;

  const [attRows, feedbackRows, subRows, adminMsgRows] = await Promise.all([
    db.all(
      'SELECT date_iso, period_id, status, subject_code, abbr, subject_name, updated_at FROM attendance WHERE roll_number = ?',
      rollNumber
    ),
    db.all(
      'SELECT id, roll_number, message, admin_reply, admin_replied_at, created_at FROM feedback WHERE roll_number = ? ORDER BY created_at DESC',
      rollNumber
    ),
    db.all(
      'SELECT date_iso, submitted_at FROM day_submissions WHERE roll_number = ?',
      rollNumber
    ),
    db.all(
      'SELECT id, roll_number, feedback_id, message, is_read, created_at FROM admin_messages WHERE roll_number = ? ORDER BY created_at DESC LIMIT 50',
      rollNumber
    ),
  ]);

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
      messagingBlocked: Boolean(student.messaging_blocked),
      messagingBlockedAt: student.messaging_blocked_at ?? null,
      createdAt: student.created_at,
    },
    attendance,
    submissions,
    feedback: feedbackRows.map((f) => ({
      id: f.id,
      rollNumber: f.roll_number,
      message: f.message,
      adminReply: f.admin_reply ?? null,
      adminRepliedAt: f.admin_replied_at ?? null,
      createdAt: f.created_at,
    })),
    adminMessages: adminMsgRows.map((m) => ({
      id: m.id,
      rollNumber: m.roll_number,
      feedbackId: m.feedback_id ?? null,
      message: m.message,
      isRead: Boolean(m.is_read),
      createdAt: m.created_at,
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
  // Always evaluate campus date in IST (Asia/Kolkata) so UTC servers (e.g. Render) never drift
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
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
      return sendJson(res, 200, { ok: true, database: db.mode, realtime: 'sse' }, req);
    }

    if (pathname === '/api/events' && req.method === 'GET') {
      const token = url.searchParams.get('token') || '';
      const row = token
        ? await db.get('SELECT roll_number FROM sessions WHERE token = ?', token)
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
      if (!/^\d{6}$/.test(password)) {
        return sendJson(res, 400, { error: 'Password must be exactly 6 numeric digits (0–9).' });
      }
      if (!section) {
        return sendJson(res, 400, { error: 'Please select Section B or C.' });
      }

      const existingRoll = await db.get('SELECT roll_number FROM students WHERE roll_number = ?', roll);
      if (existingRoll) {
        return sendJson(res, 409, { error: `An account for ${roll} already exists. Please sign in.` });
      }

      const existingEmail = await db.get('SELECT roll_number FROM students WHERE email = ?', email);
      if (existingEmail) {
        return sendJson(res, 409, {
          error: `That email is already registered to roll number ${existingEmail.roll_number}.`,
        });
      }

      const passwordHash = await hashPassword(password);
      await db.run(
        'INSERT INTO students (roll_number, email, name, password_hash, section, target_percentage, last_working_day, created_at) VALUES (?, ?, ?, ?, ?, 85, ?, ?)',
        roll,
        email,
        name,
        passwordHash,
        section,
        '2027-03-31',
        new Date().toISOString()
      );

      const token = await createSession(roll);
      const store = await buildStudentPayload(roll);
      return sendJson(res, 201, { token, store }, req);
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
      if (!/^\d{6}$/.test(password)) {
        return sendJson(res, 400, { error: 'Password must be exactly 6 numeric digits (0–9).' });
      }

      const student = await db.get(
        'SELECT roll_number, email, password_hash FROM students WHERE roll_number = ?',
        roll
      );
      if (!student) {
        return sendJson(res, 404, {
          error: `No account found for ${roll}. Switch to Register to create your account.`,
        });
      }
      if (student.email !== email) {
        return sendJson(res, 401, { error: 'Email does not match this student account.' });
      }
      if (!(await verifyPassword(password, student.password_hash))) {
        return sendJson(res, 401, { error: 'Incorrect password.' });
      }

      const token = await createSession(roll);
      const store = await buildStudentPayload(roll);
      return sendJson(res, 200, { token, store }, req);
    }

    if (pathname === '/api/auth/forgot-password/verify-email' && req.method === 'POST') {
      if (!checkRateLimit(req, 20)) {
        return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes.' }, req);
      }
      const body = await readBody(req);
      const roll = normalizeRollNumber(body.rollNumber);
      const email = String(body.email || '').trim().toLowerCase();

      if (!isValidAllowedRollNumber(roll)) {
        return sendJson(res, 400, {
          error: 'Roll number must be in 24HM1A3001–24HM1A30G7 or 25HM5A3001–25HM5A3011.',
        });
      }
      if (!isValidEmail(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid personal email address.' });
      }

      const student = await db.get(
        'SELECT roll_number, email FROM students WHERE roll_number = ?',
        roll
      );
      if (!student) {
        return sendJson(res, 404, { error: `No registered account found for ${roll}.` });
      }
      if (student.email !== email) {
        return sendJson(res, 401, {
          error: 'Entered email does not match the registered email for this roll number.',
        });
      }

      const resetToken = createResetToken(roll, email);
      return sendJson(res, 200, { verified: true, resetToken }, req);
    }

    if (pathname === '/api/auth/forgot-password/reset' && req.method === 'POST') {
      if (!checkRateLimit(req, 20)) {
        return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes.' }, req);
      }
      const body = await readBody(req);
      const roll = normalizeRollNumber(body.rollNumber);
      const email = String(body.email || '').trim().toLowerCase();
      const resetToken = String(body.resetToken || '');
      const newPassword = String(body.newPassword || '');

      if (!isValidAllowedRollNumber(roll) || !isValidEmail(email)) {
        return sendJson(res, 400, { error: 'Valid roll number and email required.' });
      }
      if (!/^\d{6}$/.test(newPassword)) {
        return sendJson(res, 400, { error: 'New password must be exactly 6 numeric digits (0–9).' });
      }
      if (!verifyResetToken(resetToken, roll, email)) {
        return sendJson(res, 401, { error: 'Email verification expired or invalid. Please verify email again.' });
      }

      const student = await db.get(
        'SELECT roll_number, email FROM students WHERE roll_number = ?',
        roll
      );
      if (!student || student.email !== email) {
        return sendJson(res, 401, { error: 'Email does not match this student account.' });
      }

      await db.run(
        'UPDATE students SET password_hash = ? WHERE roll_number = ?',
        await hashPassword(newPassword),
        roll
      );
      return sendJson(res, 200, { ok: true }, req);
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const auth = await getAuthenticatedRoll(req);
      if (auth) {
        await db.run('DELETE FROM sessions WHERE token = ?', auth.token);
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
      await db.run(
        'INSERT INTO admin_sessions (token, email, created_at) VALUES (?, ?, ?)',
        token,
        ADMIN_EMAIL,
        new Date().toISOString()
      );
      return sendJson(res, 200, { adminToken: token, email: ADMIN_EMAIL }, req);
    }

    if (pathname === '/api/admin/logout' && req.method === 'POST') {
      const admin = await getAuthenticatedAdmin(req);
      if (admin) {
        await db.run('DELETE FROM admin_sessions WHERE token = ?', admin.token);
      }
      return sendJson(res, 200, { ok: true }, req);
    }

    if (pathname.startsWith('/api/admin/')) {
      const admin = await getAuthenticatedAdmin(req);
      if (!admin) {
        return sendJson(res, 401, { error: 'Admin authorization required.' }, req);
      }

      if (pathname === '/api/admin/overview' && req.method === 'GET') {
        const [students, attRows, subAgg, ttRows, feedbacks, adminMsgs] = await Promise.all([
          db.all(
            'SELECT roll_number, email, name, password_hash, section, target_percentage, last_working_day, messaging_blocked, messaging_blocked_at, created_at FROM students'
          ),
          db.all(
            'SELECT roll_number, date_iso, period_id, status, subject_code, abbr, subject_name, updated_at FROM attendance'
          ),
          db.all('SELECT roll_number, COUNT(*) AS submitted_days FROM day_submissions GROUP BY roll_number'),
          db.all('SELECT section, data_json FROM timetables'),
          db.all(
            'SELECT id, roll_number, message, admin_reply, admin_replied_at, created_at FROM feedback ORDER BY created_at DESC'
          ),
          db.all(
            'SELECT id, roll_number, feedback_id, message, is_read, created_at FROM admin_messages ORDER BY created_at DESC LIMIT 100'
          ),
        ]);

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
              messagingBlocked: false,
              messagingBlockedAt: null,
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
            messagingBlocked: Boolean(st.messaging_blocked),
            messagingBlockedAt: st.messaging_blocked_at ?? null,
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
              adminReply: f.admin_reply ?? null,
              adminRepliedAt: f.admin_replied_at ?? null,
              createdAt: f.created_at,
            })),
            adminMessages: adminMsgs.map((m) => ({
              id: m.id,
              rollNumber: m.roll_number,
              feedbackId: m.feedback_id ?? null,
              message: m.message,
              isRead: Boolean(m.is_read),
              createdAt: m.created_at,
            })),
          },
          req
        );
      }

      if (pathname === '/api/admin/reset-password' && req.method === 'POST') {
        const body = await readBody(req);
        const roll = normalizeRollNumber(body.rollNumber);
        const newPassword = String(body.newPassword || '');
        if (!isValidAllowedRollNumber(roll) || !/^\d{6}$/.test(newPassword)) {
          return sendJson(res, 400, { error: 'Valid roll number and 6-digit numeric password required.' }, req);
        }
        const exists = await db.get('SELECT roll_number FROM students WHERE roll_number = ?', roll);
        if (!exists) return sendJson(res, 404, { error: 'Student is not registered.' }, req);
        await db.run(
          'UPDATE students SET password_hash = ? WHERE roll_number = ?',
          await hashPassword(newPassword),
          roll
        );
        return sendJson(res, 200, { ok: true }, req);
      }

      if (pathname === '/api/admin/messages' && req.method === 'POST') {
        const body = await readBody(req);
        const roll = normalizeRollNumber(body.rollNumber);
        const message = String(body.message || '').trim().slice(0, 500);
        const feedbackId = body.feedbackId ? String(body.feedbackId).trim() : null;
        if (!isValidAllowedRollNumber(roll) || !message) {
          return sendJson(res, 400, { error: 'Valid student roll number and message (max 500 chars) are required.' }, req);
        }
        const exists = await db.get('SELECT roll_number FROM students WHERE roll_number = ?', roll);
        if (!exists) {
          return sendJson(res, 404, { error: 'Student is not registered yet.' }, req);
        }
        const nowISO = new Date().toISOString();
        const msgId = `am_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        await db.run(
          'INSERT INTO admin_messages (id, roll_number, feedback_id, message, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)',
          msgId,
          roll,
          feedbackId,
          message,
          nowISO
        );
        if (feedbackId) {
          await db.run(
            'UPDATE feedback SET admin_reply = ?, admin_replied_at = ? WHERE id = ? AND roll_number = ?',
            message,
            nowISO,
            feedbackId,
            roll
          );
        }
        broadcastStudentUpdate(roll);
        return sendJson(res, 201, { ok: true, id: msgId, createdAt: nowISO }, req);
      }

      if (pathname === '/api/admin/messaging-block' && req.method === 'POST') {
        const body = await readBody(req);
        const roll = normalizeRollNumber(body.rollNumber);
        const blocked = Boolean(body.blocked);
        if (!isValidAllowedRollNumber(roll)) {
          return sendJson(res, 400, { error: 'Valid student roll number is required.' }, req);
        }
        const exists = await db.get('SELECT roll_number FROM students WHERE roll_number = ?', roll);
        if (!exists) {
          return sendJson(res, 404, { error: 'Student is not registered yet.' }, req);
        }
        const blockedAt = blocked ? new Date().toISOString() : null;
        await db.run(
          'UPDATE students SET messaging_blocked = ?, messaging_blocked_at = ? WHERE roll_number = ?',
          blocked ? 1 : 0,
          blockedAt,
          roll
        );
        broadcastStudentUpdate(roll);
        return sendJson(res, 200, { ok: true, rollNumber: roll, messagingBlocked: blocked }, req);
      }

      if (pathname.startsWith('/api/admin/student/') && req.method === 'DELETE') {
        const roll = normalizeRollNumber(pathname.split('/').pop());
        if (!isValidAllowedRollNumber(roll)) {
          return sendJson(res, 400, { error: 'Invalid roll number.' }, req);
        }
        await db.run('DELETE FROM students WHERE roll_number = ?', roll);
        return sendJson(res, 200, { ok: true, deleted: roll }, req);
      }

      return sendJson(res, 404, { error: 'Admin endpoint not found.' }, req);
    }

    // Protected routes below
    if (pathname.startsWith('/api/')) {
      const auth = await getAuthenticatedRoll(req);
      if (!auth) {
        return sendJson(res, 401, { error: 'Unauthorized. Please sign in.' });
      }

      if (pathname === '/api/me' && req.method === 'GET') {
        const store = await buildStudentPayload(auth.rollNumber);
        if (!store) return sendJson(res, 404, { error: 'Student not found.' });
        return sendJson(res, 200, { store }, req);
      }

      if (pathname === '/api/profile' && req.method === 'PATCH') {
        const body = await readBody(req);
        const current = await db.get(
          'SELECT name, section, target_percentage, last_working_day FROM students WHERE roll_number = ?',
          auth.rollNumber
        );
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

        await db.run(
          'UPDATE students SET name = ?, section = ?, target_percentage = ?, last_working_day = ? WHERE roll_number = ?',
          nextName,
          nextSection,
          nextTarget,
          nextLastDay,
          auth.rollNumber
        );

        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: await buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/profile/change-password' && req.method === 'POST') {
        const body = await readBody(req);
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (!/^\d{6}$/.test(newPassword)) {
          return sendJson(res, 400, { error: 'New password must be exactly 6 numeric digits (0–9).' });
        }
        const student = await db.get(
          'SELECT password_hash FROM students WHERE roll_number = ?',
          auth.rollNumber
        );
        if (!student) return sendJson(res, 404, { error: 'Student not found.' });
        if (!(await verifyPassword(currentPassword, student.password_hash))) {
          return sendJson(res, 401, { error: 'Current password is incorrect.' });
        }
        await db.run(
          'UPDATE students SET password_hash = ? WHERE roll_number = ?',
          await hashPassword(newPassword),
          auth.rollNumber
        );
        return sendJson(res, 200, { ok: true }, req);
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

        const existingSub = await db.get(
          'SELECT submitted_at FROM day_submissions WHERE roll_number = ? AND date_iso = ?',
          auth.rollNumber,
          dateISO
        );
        if (existingSub) {
          const subMs = Date.parse(existingSub.submitted_at);
          const expired = Number.isFinite(subMs) && Date.now() - subMs >= 24 * 60 * 60 * 1000;
          return sendJson(res, 403, {
            error: expired
              ? '1-day undo window has expired — submitted attendance is permanently locked.'
              : 'This day is already submitted. Click Undo Submit (available up to 1 day) to make changes.',
          });
        }

        if (status === 'present' || status === 'absent') {
          await db.run(
            `INSERT INTO attendance (roll_number, date_iso, period_id, status, subject_code, abbr, subject_name, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(roll_number, date_iso, period_id) DO UPDATE SET
               status = EXCLUDED.status,
               subject_code = EXCLUDED.subject_code,
               abbr = EXCLUDED.abbr,
               subject_name = EXCLUDED.subject_name,
               updated_at = EXCLUDED.updated_at`,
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
        return sendJson(res, 200, { store: await buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/profile/change-password' && req.method === 'POST') {
        const body = await readBody(req);
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (!/^\d{6}$/.test(newPassword)) {
          return sendJson(res, 400, { error: 'New password must be exactly 6 numeric digits (0–9).' });
        }
        const student = await db.get(
          'SELECT password_hash FROM students WHERE roll_number = ?',
          auth.rollNumber
        );
        if (!student) return sendJson(res, 404, { error: 'Student not found.' });
        if (!(await verifyPassword(currentPassword, student.password_hash))) {
          return sendJson(res, 401, { error: 'Current password is incorrect.' });
        }
        await db.run(
          'UPDATE students SET password_hash = ? WHERE roll_number = ?',
          await hashPassword(newPassword),
          auth.rollNumber
        );
        return sendJson(res, 200, { ok: true }, req);
      }

      if (pathname === '/api/attendance/batch' && req.method === 'PUT') {
        const body = await readBody(req);
        const dateISO = String(body.dateISO || '').slice(0, 10);
        const records = Array.isArray(body.records) ? body.records : [];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || records.length === 0) {
          return sendJson(res, 400, { error: 'Invalid dateISO or records.' });
        }
        if (dateISO > toLocalDateISO()) {
          return sendJson(res, 400, { error: 'Future dates cannot be edited.' });
        }

        const existingSub = await db.get(
          'SELECT submitted_at FROM day_submissions WHERE roll_number = ? AND date_iso = ?',
          auth.rollNumber,
          dateISO
        );
        if (existingSub) {
          const subMs = Date.parse(existingSub.submitted_at);
          const expired = Number.isFinite(subMs) && Date.now() - subMs >= 24 * 60 * 60 * 1000;
          return sendJson(res, 403, {
            error: expired
              ? '1-day undo window has expired — submitted attendance is permanently locked.'
              : 'This day is already submitted. Click Undo Submit (available up to 1 day) to make changes.',
          });
        }

        const nowISO = new Date().toISOString();
        for (const rec of records) {
          const periodId = String(rec.periodId || '');
          const status = rec.status === 'present' || rec.status === 'absent' ? rec.status : null;
          if (!periodId || !status) continue;
          await db.run(
            `INSERT INTO attendance (roll_number, date_iso, period_id, status, subject_code, abbr, subject_name, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(roll_number, date_iso, period_id) DO UPDATE SET
               status = EXCLUDED.status,
               subject_code = EXCLUDED.subject_code,
               abbr = EXCLUDED.abbr,
               subject_name = EXCLUDED.subject_name,
               updated_at = EXCLUDED.updated_at`,
            auth.rollNumber,
            dateISO,
            periodId,
            status,
            String(rec.subjectCode || ''),
            String(rec.abbr || ''),
            String(rec.subjectName || ''),
            nowISO
          );
        }

        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: await buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/profile/change-password' && req.method === 'POST') {
        const body = await readBody(req);
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (!/^\d{6}$/.test(newPassword)) {
          return sendJson(res, 400, { error: 'New password must be exactly 6 numeric digits (0–9).' });
        }
        const student = await db.get(
          'SELECT password_hash FROM students WHERE roll_number = ?',
          auth.rollNumber
        );
        if (!student) return sendJson(res, 404, { error: 'Student not found.' });
        if (!(await verifyPassword(currentPassword, student.password_hash))) {
          return sendJson(res, 401, { error: 'Current password is incorrect.' });
        }
        await db.run(
          'UPDATE students SET password_hash = ? WHERE roll_number = ?',
          await hashPassword(newPassword),
          auth.rollNumber
        );
        return sendJson(res, 200, { ok: true }, req);
      }

      if (pathname === '/api/attendance/submit' && req.method === 'POST') {
        const body = await readBody(req);
        const dateISO = String(body.dateISO || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || dateISO > toLocalDateISO()) {
          return sendJson(res, 400, { error: 'Invalid dateISO for submission.' });
        }

        const records = Array.isArray(body.records) ? body.records : [];
        const nowISO = new Date().toISOString();
        for (const rec of records) {
          const periodId = String(rec.periodId || '');
          const status = rec.status === 'present' || rec.status === 'absent' ? rec.status : null;
          if (!periodId || !status) continue;
          await db.run(
            `INSERT INTO attendance (roll_number, date_iso, period_id, status, subject_code, abbr, subject_name, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(roll_number, date_iso, period_id) DO UPDATE SET
               status = EXCLUDED.status,
               subject_code = EXCLUDED.subject_code,
               abbr = EXCLUDED.abbr,
               subject_name = EXCLUDED.subject_name,
               updated_at = EXCLUDED.updated_at`,
            auth.rollNumber,
            dateISO,
            periodId,
            status,
            String(rec.subjectCode || ''),
            String(rec.abbr || ''),
            String(rec.subjectName || ''),
            nowISO
          );
        }

        const already = await db.get(
          'SELECT submitted_at FROM day_submissions WHERE roll_number = ? AND date_iso = ?',
          auth.rollNumber,
          dateISO
        );
        if (!already) {
          await db.run(
            'INSERT INTO day_submissions (roll_number, date_iso, submitted_at) VALUES (?, ?, ?)',
            auth.rollNumber,
            dateISO,
            nowISO
          );
        }
        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: await buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/profile/change-password' && req.method === 'POST') {
        const body = await readBody(req);
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (!/^\d{6}$/.test(newPassword)) {
          return sendJson(res, 400, { error: 'New password must be exactly 6 numeric digits (0–9).' });
        }
        const student = await db.get(
          'SELECT password_hash FROM students WHERE roll_number = ?',
          auth.rollNumber
        );
        if (!student) return sendJson(res, 404, { error: 'Student not found.' });
        if (!(await verifyPassword(currentPassword, student.password_hash))) {
          return sendJson(res, 401, { error: 'Current password is incorrect.' });
        }
        await db.run(
          'UPDATE students SET password_hash = ? WHERE roll_number = ?',
          await hashPassword(newPassword),
          auth.rollNumber
        );
        return sendJson(res, 200, { ok: true }, req);
      }

      if (pathname === '/api/attendance/undo-submit' && req.method === 'POST') {
        const body = await readBody(req);
        const dateISO = String(body.dateISO || '').slice(0, 10);
        const existing = await db.get(
          'SELECT submitted_at FROM day_submissions WHERE roll_number = ? AND date_iso = ?',
          auth.rollNumber,
          dateISO
        );
        if (!existing) {
          return sendJson(res, 404, { error: 'No submission found for this date.' });
        }
        const submittedMs = Date.parse(existing.submitted_at);
        if (Number.isFinite(submittedMs) && Date.now() - submittedMs >= 24 * 60 * 60 * 1000) {
          return sendJson(res, 403, {
            error: '1-day undo window has expired — submitted attendance is permanently locked.',
          });
        }
        await db.run(
          'DELETE FROM day_submissions WHERE roll_number = ? AND date_iso = ?',
          auth.rollNumber,
          dateISO
        );
        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: await buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/profile/change-password' && req.method === 'POST') {
        const body = await readBody(req);
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (!/^\d{6}$/.test(newPassword)) {
          return sendJson(res, 400, { error: 'New password must be exactly 6 numeric digits (0–9).' });
        }
        const student = await db.get(
          'SELECT password_hash FROM students WHERE roll_number = ?',
          auth.rollNumber
        );
        if (!student) return sendJson(res, 404, { error: 'Student not found.' });
        if (!(await verifyPassword(currentPassword, student.password_hash))) {
          return sendJson(res, 401, { error: 'Current password is incorrect.' });
        }
        await db.run(
          'UPDATE students SET password_hash = ? WHERE roll_number = ?',
          await hashPassword(newPassword),
          auth.rollNumber
        );
        return sendJson(res, 200, { ok: true }, req);
      }

      if (pathname === '/api/feedback' && req.method === 'POST') {
        const studentRow = await db.get(
          'SELECT messaging_blocked FROM students WHERE roll_number = ?',
          auth.rollNumber
        );
        if (studentRow && studentRow.messaging_blocked) {
          return sendJson(
            res,
            403,
            { error: 'Messaging is blocked by Admin for your account.' },
            req
          );
        }
        const body = await readBody(req);
        const msg = String(body.message || '').trim().slice(0, 500);
        if (!msg) return sendJson(res, 400, { error: 'Feedback message cannot be empty.' });
        const id = `fb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        await db.run(
          'INSERT INTO feedback (id, roll_number, message, created_at) VALUES (?, ?, ?, ?)',
          id,
          auth.rollNumber,
          msg,
          new Date().toISOString()
        );
        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 201, { store: await buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname === '/api/messages/read' && req.method === 'POST') {
        await db.run(
          'UPDATE admin_messages SET is_read = 1 WHERE roll_number = ? AND is_read = 0',
          auth.rollNumber
        );
        broadcastStudentUpdate(auth.rollNumber);
        return sendJson(res, 200, { store: await buildStudentPayload(auth.rollNumber) }, req);
      }

      if (pathname.startsWith('/api/timetables/')) {
        const parts = pathname.split('/').filter(Boolean); // ['api', 'timetables', 'B', ('reset')]
        const sec = parts[2] === 'B' || parts[2] === 'C' ? parts[2] : null;
        if (!sec) return sendJson(res, 400, { error: 'Invalid section.' });

        if (parts.length === 3 && req.method === 'GET') {
          if (timetableCache.has(sec)) {
            return sendJson(res, 200, { timetable: timetableCache.get(sec) }, req);
          }
          const row = await db.get('SELECT data_json FROM timetables WHERE section = ?', sec);
          const parsed = row ? JSON.parse(row.data_json) : null;
          timetableCache.set(sec, parsed);
          return sendJson(res, 200, { timetable: parsed }, req);
        }

        if (parts.length === 3 && req.method === 'PUT') {
          const body = await readBody(req);
          if (!body.timetable || !body.timetable.days) {
            return sendJson(res, 400, { error: 'Invalid timetable payload.' });
          }
          const tt = { ...body.timetable, section: sec, lastUpdatedAt: new Date().toISOString() };
          await db.run(
            `INSERT INTO timetables (section, data_json, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(section) DO UPDATE SET data_json = EXCLUDED.data_json, updated_at = EXCLUDED.updated_at`,
            sec,
            JSON.stringify(tt),
            new Date().toISOString()
          );
          timetableCache.set(sec, tt);
          broadcastTimetableUpdate(sec);
          return sendJson(res, 200, { timetable: tt }, req);
        }

        if (parts.length === 4 && parts[3] === 'reset' && req.method === 'POST') {
          await db.run('DELETE FROM timetables WHERE section = ?', sec);
          timetableCache.set(sec, null);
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

initDb()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`MassBunk API server listening on http://localhost:${PORT} (DB: ${db.mode})`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize MassBunk database:', err);
    process.exit(1);
  });
