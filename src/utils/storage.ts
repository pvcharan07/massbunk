import { getOfficialTimetable } from '../data/timetables';
import {
  FeedbackEntry,
  SectionId,
  SectionTimetable,
  StudentAttendanceMap,
  StudentProfile,
  StudentStore,
} from '../types';
import { addDaysISO, getScheduledPeriodsForDate, toLocalDateISO } from './attendance';
import { normalizeRollNumber } from './rollNumbers';

const ACCOUNTS_KEY = 'massbunk_accounts_v1';
const SESSION_KEY = 'massbunk_session_v1';
const TIMETABLE_B_KEY = 'massbunk_timetable_B_v1';
const TIMETABLE_C_KEY = 'massbunk_timetable_C_v1';

// Simple deterministic demo-only hash (NOT production cryptography; clearly labeled in UI)
export function demoHashPassword(password: string): string {
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    hash = (hash << 5) - hash + password.charCodeAt(i);
    hash |= 0;
  }
  return `demo_${Math.abs(hash).toString(36)}_${password.length}`;
}

export function loadAllAccounts(): Record<string, StudentStore> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, StudentStore>;
  } catch {
    return {};
  }
}

export function saveAllAccounts(accounts: Record<string, StudentStore>): void {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getStudentStore(rollNumber: string): StudentStore | null {
  const norm = normalizeRollNumber(rollNumber);
  const accounts = loadAllAccounts();
  return accounts[norm] ?? null;
}

export function saveStudentStore(store: StudentStore): void {
  const norm = normalizeRollNumber(store.profile.rollNumber);
  const accounts = loadAllAccounts();
  accounts[norm] = {
    ...store,
    profile: { ...store.profile, rollNumber: norm },
  };
  saveAllAccounts(accounts);
}

export function getActiveRollNumber(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

export function setActiveRollNumber(rollNumber: string | null): void {
  if (rollNumber) {
    localStorage.setItem(SESSION_KEY, normalizeRollNumber(rollNumber));
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

export function loadSectionTimetable(section: SectionId): SectionTimetable {
  const key = section === 'B' ? TIMETABLE_B_KEY : TIMETABLE_C_KEY;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      return JSON.parse(raw) as SectionTimetable;
    }
  } catch {
    // fallback to official
  }
  return getOfficialTimetable(section);
}

export function saveSectionTimetable(timetable: SectionTimetable): void {
  const key = timetable.section === 'B' ? TIMETABLE_B_KEY : TIMETABLE_C_KEY;
  localStorage.setItem(
    key,
    JSON.stringify({
      ...timetable,
      lastUpdatedAt: new Date().toISOString(),
    })
  );
}

export function resetSectionTimetable(section: SectionId): SectionTimetable {
  const official = getOfficialTimetable(section);
  const key = section === 'B' ? TIMETABLE_B_KEY : TIMETABLE_C_KEY;
  localStorage.removeItem(key);
  return official;
}

export function createNewStudentStore(params: {
  rollNumber: string;
  email: string;
  name: string;
  password: string;
  section: SectionId;
}): StudentStore {
  const profile: StudentProfile = {
    rollNumber: normalizeRollNumber(params.rollNumber),
    email: params.email.trim().toLowerCase(),
    name: params.name.trim(),
    passwordHash: demoHashPassword(params.password),
    section: params.section,
    targetPercentage: 75,
    lastWorkingDay: '2026-11-11',
    createdAt: new Date().toISOString(),
  };
  return {
    profile,
    attendance: {},
    submissions: {},
    feedback: [],
    isSampleDemo: false,
  };
}

/**
 * Generates realistic, clearly labeled SAMPLE DEMO attendance for the past 21 days
 * using the student's actual section timetable so the user can preview charts/heatmap.
 */
export function buildSampleDemoAttendance(
  timetable: SectionTimetable,
  todayISO: string = toLocalDateISO()
): StudentAttendanceMap {
  const sample: StudentAttendanceMap = {};
  for (let offset = 1; offset <= 21; offset++) {
    const dISO = addDaysISO(todayISO, -offset);
    const periods = getScheduledPeriodsForDate(timetable, dISO);
    periods.forEach((p, idx) => {
      // Deterministic pattern (~82% present)
      const isAbsent = (offset + idx) % 6 === 0;
      sample[`${dISO}::${p.id}`] = {
        status: isAbsent ? 'absent' : 'present',
        updatedAt: `${dISO}T16:00:00.000Z`,
        subjectCode: p.subjectCode,
        abbr: p.abbr,
        subjectName: p.subjectName,
      };
    });
  }
  return sample;
}

export function appendFeedback(
  store: StudentStore,
  message: string
): StudentStore {
  const entry: FeedbackEntry = {
    id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    rollNumber: store.profile.rollNumber,
    message: message.trim().slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  const updated: StudentStore = {
    ...store,
    feedback: [entry, ...store.feedback],
  };
  saveStudentStore(updated);
  return updated;
}
