import { getOfficialTimetable } from '../data/timetables';
import {
  AttendanceStatus,
  SectionId,
  SectionTimetable,
  StudentAttendanceMap,
  StudentProfile,
  StudentStore,
  TimetablePeriod,
} from '../types';

const TOKEN_KEY = 'massbunk_auth_token_v1';
const CACHE_ME_KEY = 'massbunk_cache_me_v1';
const CACHE_TT_PREFIX = 'massbunk_cache_tt_v1_';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(CACHE_ME_KEY);
  }
}

export function getCachedMe(): StudentStore | null {
  try {
    const raw = localStorage.getItem(CACHE_ME_KEY);
    return raw ? (JSON.parse(raw) as StudentStore) : null;
  } catch {
    return null;
  }
}

export function setCachedMe(store: StudentStore | null): void {
  if (store) localStorage.setItem(CACHE_ME_KEY, JSON.stringify(store));
  else localStorage.removeItem(CACHE_ME_KEY);
}

export function getCachedTimetable(section: SectionId): SectionTimetable | null {
  try {
    const raw = localStorage.getItem(`${CACHE_TT_PREFIX}${section}`);
    return raw ? (JSON.parse(raw) as SectionTimetable) : null;
  } catch {
    return null;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function apiRegister(params: {
  rollNumber: string;
  email: string;
  name: string;
  password: string;
  section: SectionId;
}): Promise<{ token: string; store: StudentStore }> {
  const res = await apiFetch<{ token: string; store: StudentStore }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setAuthToken(res.token);
  return res;
}

export async function apiLogin(params: {
  rollNumber: string;
  email: string;
  password: string;
}): Promise<{ token: string; store: StudentStore }> {
  const res = await apiFetch<{ token: string; store: StudentStore }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setAuthToken(res.token);
  return res;
}

export async function apiLogout(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } finally {
    setAuthToken(null);
  }
}

export async function apiFetchMe(): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/me');
  setCachedMe(res.store);
  return res.store;
}

const LAST_CREDS_KEY = 'massbunk_last_login_v1';

export function saveLastLoginHints(rollNumber: string, email: string): void {
  localStorage.setItem(LAST_CREDS_KEY, JSON.stringify({ rollNumber, email }));
}

export function getLastLoginHints(): { rollNumber: string; email: string } | null {
  try {
    const raw = localStorage.getItem(LAST_CREDS_KEY);
    return raw ? (JSON.parse(raw) as { rollNumber: string; email: string }) : null;
  } catch {
    return null;
  }
}

export async function apiUpdateProfile(
  patch: Partial<Pick<StudentProfile, 'name' | 'section' | 'targetPercentage' | 'lastWorkingDay'>>
): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.store;
}

export async function apiChangePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiFetch<{ ok: boolean }>('/api/profile/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function apiVerifyForgotEmail(
  rollNumber: string,
  email: string
): Promise<{ verified: boolean; resetToken: string }> {
  return apiFetch<{ verified: boolean; resetToken: string }>(
    '/api/auth/forgot-password/verify-email',
    {
      method: 'POST',
      body: JSON.stringify({ rollNumber, email }),
    }
  );
}

export async function apiResetForgotPassword(
  rollNumber: string,
  email: string,
  resetToken: string,
  newPassword: string
): Promise<void> {
  await apiFetch<{ ok: boolean }>('/api/auth/forgot-password/reset', {
    method: 'POST',
    body: JSON.stringify({ rollNumber, email, resetToken, newPassword }),
  });
}

export async function apiMarkAttendance(
  period: TimetablePeriod,
  dateISO: string,
  status: AttendanceStatus
): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/attendance', {
    method: 'PUT',
    body: JSON.stringify({
      dateISO,
      periodId: period.id,
      status,
      subjectCode: period.subjectCode,
      abbr: period.abbr,
      subjectName: period.subjectName,
    }),
  });
  return res.store;
}

export async function apiMarkAllPeriods(
  periods: TimetablePeriod[],
  dateISO: string,
  status: 'present' | 'absent'
): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/attendance/batch', {
    method: 'PUT',
    body: JSON.stringify({
      dateISO,
      records: periods.map((p) => ({
        periodId: p.id,
        status,
        subjectCode: p.subjectCode,
        abbr: p.abbr,
        subjectName: p.subjectName,
      })),
    }),
  });
  return res.store;
}

export async function apiSubmitDay(
  dateISO: string,
  records?: Array<{
    periodId: string;
    status: 'present' | 'absent';
    subjectCode: string;
    abbr: string;
    subjectName: string;
  }>
): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/attendance/submit', {
    method: 'POST',
    body: JSON.stringify({ dateISO, records }),
  });
  return res.store;
}

export async function apiUndoSubmitDay(dateISO: string): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/attendance/undo-submit', {
    method: 'POST',
    body: JSON.stringify({ dateISO }),
  });
  return res.store;
}

export async function apiSendFeedback(message: string): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/feedback', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
  return res.store;
}

export async function apiMarkAdminMessagesRead(): Promise<StudentStore> {
  const res = await apiFetch<{ store: StudentStore }>('/api/messages/read', {
    method: 'POST',
  });
  return res.store;
}

export async function apiLoadSectionTimetable(section: SectionId): Promise<SectionTimetable> {
  const res = await apiFetch<{ timetable: SectionTimetable | null }>(`/api/timetables/${section}`);
  const tt = res.timetable ?? getOfficialTimetable(section);
  localStorage.setItem(`${CACHE_TT_PREFIX}${section}`, JSON.stringify(tt));
  return tt;
}

export async function apiSaveSectionTimetable(
  timetable: SectionTimetable
): Promise<SectionTimetable> {
  const res = await apiFetch<{ timetable: SectionTimetable }>(
    `/api/timetables/${timetable.section}`,
    {
      method: 'PUT',
      body: JSON.stringify({ timetable }),
    }
  );
  return res.timetable;
}

export async function apiResetSectionTimetable(section: SectionId): Promise<SectionTimetable> {
  await apiFetch(`/api/timetables/${section}/reset`, { method: 'POST' });
  return getOfficialTimetable(section);
}

// Admin API
const ADMIN_TOKEN_KEY = 'massbunk_admin_token_v1';

export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string | null): void {
  if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
  else localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export interface AdminRosterEntry {
  rollNumber: string;
  registered: boolean;
  name: string | null;
  email: string | null;
  passwordStatus: string | null;
  section: SectionId | null;
  targetPercentage: number | null;
  lastWorkingDay: string | null;
  messagingBlocked?: boolean;
  messagingBlockedAt?: string | null;
  createdAt: string | null;
  attendance: StudentAttendanceMap;
  submittedDays: number;
}

export interface AdminOverview {
  adminEmail: string;
  totalAllowed: number;
  registeredCount: number;
  unregisteredCount: number;
  timetables: Partial<Record<SectionId, SectionTimetable>>;
  roster: AdminRosterEntry[];
  feedbacks: Array<{
    id: string;
    rollNumber: string;
    message: string;
    adminReply?: string | null;
    adminRepliedAt?: string | null;
    createdAt: string;
  }>;
  adminMessages?: Array<{
    id: string;
    rollNumber: string;
    feedbackId: string | null;
    message: string;
    isRead: boolean;
    createdAt: string;
  }>;
}

async function adminFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Admin request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function apiAdminLogin(email: string, password: string): Promise<{ adminToken: string; email: string }> {
  const res = await adminFetch<{ adminToken: string; email: string }>('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setAdminToken(res.adminToken);
  return res;
}

export async function apiAdminLogout(): Promise<void> {
  try {
    await adminFetch('/api/admin/logout', { method: 'POST' });
  } finally {
    setAdminToken(null);
  }
}

export async function apiAdminOverview(): Promise<AdminOverview> {
  return adminFetch<AdminOverview>('/api/admin/overview');
}

export async function apiAdminResetStudentPassword(
  rollNumber: string,
  newPassword: string
): Promise<void> {
  await adminFetch('/api/admin/reset-password', {
    method: 'POST',
    body: JSON.stringify({ rollNumber, newPassword }),
  });
}

export async function apiAdminDeleteStudent(rollNumber: string): Promise<void> {
  await adminFetch(`/api/admin/student/${encodeURIComponent(rollNumber)}`, {
    method: 'DELETE',
  });
}

export async function apiAdminSendMessage(payload: {
  rollNumber: string;
  message: string;
  feedbackId?: string | null;
}): Promise<void> {
  await adminFetch('/api/admin/messages', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiAdminSetMessagingBlocked(
  rollNumber: string,
  blocked: boolean
): Promise<void> {
  await adminFetch('/api/admin/messaging-block', {
    method: 'POST',
    body: JSON.stringify({ rollNumber, blocked }),
  });
}
