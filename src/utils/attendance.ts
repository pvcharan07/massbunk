import {
  AttendanceStatus,
  SectionTimetable,
  StudentAttendanceMap,
  TimetablePeriod,
  Weekday,
} from '../types';

const WEEKDAYS: Weekday[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function toLocalDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateISO(dateISO: string): Date {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysISO(dateISO: string, deltaDays: number): string {
  const d = parseLocalDateISO(dateISO);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateISO(d);
}

export function getWeekdayForDateISO(dateISO: string): Weekday {
  const d = parseLocalDateISO(dateISO);
  return WEEKDAYS[d.getDay()];
}

export function formatDisplayDate(dateISO: string): string {
  const d = parseLocalDateISO(dateISO);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(dateISO: string): string {
  const d = parseLocalDateISO(dateISO);
  return d.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Converts timetable effectiveFrom ("30-11-2026" DD-MM-YYYY) to ISO "2026-11-30".
 */
export function parseEffectiveFromToISO(effectiveFrom: string): string {
  const parts = effectiveFrom.trim().split('-').map(Number);
  if (parts.length === 3 && parts[0] <= 31 && parts[2] >= 2000) {
    const [dd, mm, yyyy] = parts;
    return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  }
  return '2026-11-30';
}

export function filterAttendanceFromDate(
  attendance: StudentAttendanceMap,
  startDateISO: string,
  endDateISO?: string
): StudentAttendanceMap {
  const filtered: StudentAttendanceMap = {};
  for (const [key, rec] of Object.entries(attendance)) {
    const [dateISO] = key.split('::');
    if (dateISO && dateISO >= startDateISO && (!endDateISO || dateISO <= endDateISO)) {
      filtered[key] = rec;
    }
  }
  return filtered;
}

/**
 * Builds the effective semester attendance map from semesterStartISO:
 * preserves every explicitly selected Present/Absent record, keeps
 * Sports/Library periods auto-present once completed, and leaves all other
 * unmarked classes as Pending (never defaulting them to Absent).
 */
export function buildEffectiveSemesterAttendance(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  semesterStartISO: string,
  lastWorkingDayISO?: string,
  now: Date = new Date()
): StudentAttendanceMap {
  const effective = filterAttendanceFromDate(attendance, semesterStartISO, lastWorkingDayISO);
  const todayISO = toLocalDateISO(now);
  const endISO = lastWorkingDayISO && lastWorkingDayISO < todayISO ? lastWorkingDayISO : todayISO;
  const nowMins = now.getHours() * 60 + now.getMinutes();

  let cursor = semesterStartISO;
  let guard = 0;
  while (cursor <= endISO && guard < 400) {
    const periods = getScheduledPeriodsForDate(timetable, cursor);
    for (const p of periods) {
      const key = attendanceKey(cursor, p.id);
      if (!effective[key] && isAlwaysPresentPeriod(p)) {
        const isPastDay = cursor < todayISO;
        const endMins = parseTimeToMinutes(p.endTime);
        const isEndedToday = cursor === todayISO && endMins >= 0 && nowMins >= endMins;
        if (isPastDay || isEndedToday) {
          effective[key] = {
            status: 'present',
            updatedAt: '',
            subjectCode: p.subjectCode,
            abbr: p.abbr,
            subjectName: p.subjectName,
          };
        }
      }
    }
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }

  return effective;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function getDaySubmissionLockState(
  submittedAtISO: string | undefined,
  _dateISO: string,
  now: Date = new Date()
): { isSubmitted: boolean; canUndo: boolean; remainingMs: number } {
  if (!submittedAtISO) {
    return { isSubmitted: false, canUndo: false, remainingMs: 0 };
  }
  const submittedMs = Date.parse(submittedAtISO);
  if (!Number.isFinite(submittedMs)) {
    return { isSubmitted: true, canUndo: false, remainingMs: 0 };
  }
  const elapsed = Math.max(0, now.getTime() - submittedMs);
  const remainingMs = Math.max(0, ONE_DAY_MS - elapsed);
  return {
    isSubmitted: true,
    canUndo: elapsed < ONE_DAY_MS,
    remainingMs,
  };
}

export interface CompletedSemesterStats {
  completedPeriods: number;
  attendedPeriods: number;
  recordedPresent: number;
  recordedAbsent: number;
  recordedTotal: number;
  unmarkedCompleted: number;
  percentageOfCompleted: number;
  percentageOfRecorded: number;
  detentionMarginPp: number;
  targetMarginPp: number;
  status: OverallStats['status'];
}

/**
 * Counts semester attendance from semesterStartISO up to `now` using only
 * selected Present/Absent classes (plus always-present Sports/Library);
 * unmarked classes stay Pending and are never counted as Absent.
 */
export function calculateCompletedSemesterStats(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  semesterStartISO: string,
  targetPercentage: number = 85,
  now: Date = new Date()
): CompletedSemesterStats {
  const todayISO = toLocalDateISO(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  let attendedPeriods = 0;
  let recordedPresent = 0;
  let recordedAbsent = 0;
  let unmarkedCompleted = 0;

  let cursor = semesterStartISO;
  let guard = 0;
  while (cursor <= todayISO && guard < 400) {
    const periods = getScheduledPeriodsForDate(timetable, cursor);
    for (const p of periods) {
      const st = getPeriodStatus(attendance, cursor, p.id);
      const isPastDay = cursor < todayISO;
      const endMins = parseTimeToMinutes(p.endTime);
      const isEndedToday = cursor === todayISO && endMins >= 0 && nowMins >= endMins;
      const isRecorded = st === 'present' || st === 'absent';

      if (isPastDay || isEndedToday || isRecorded) {
        const effectiveStatus =
          st === 'pending' && isAlwaysPresentPeriod(p) ? 'present' : st;
        if (effectiveStatus === 'present') {
          attendedPeriods += 1;
          if (st === 'present') recordedPresent += 1;
        } else if (effectiveStatus === 'absent') {
          if (st === 'absent') recordedAbsent += 1;
        } else {
          unmarkedCompleted += 1;
        }
      }
    }
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }

  const completedPeriods = attendedPeriods + recordedAbsent;
  const recordedTotal = recordedPresent + recordedAbsent;
  const percentageOfCompleted =
    completedPeriods > 0 ? (attendedPeriods / completedPeriods) * 100 : 0;
  const percentageOfRecorded =
    recordedTotal > 0 ? (recordedPresent / recordedTotal) * 100 : 0;

  const detentionMarginPp =
    completedPeriods > 0 ? percentageOfCompleted - DETENTION_THRESHOLD : 0;
  const targetMarginPp =
    completedPeriods > 0 ? percentageOfCompleted - targetPercentage : 0;

  let status: OverallStats['status'] = 'no_data';
  if (completedPeriods > 0) {
    if (percentageOfCompleted < DETENTION_THRESHOLD) status = 'detained_risk';
    else if (percentageOfCompleted >= targetPercentage) status = 'optimal';
    else status = 'below_target';
  }

  return {
    completedPeriods,
    attendedPeriods,
    recordedPresent,
    recordedAbsent,
    recordedTotal,
    unmarkedCompleted,
    percentageOfCompleted,
    percentageOfRecorded,
    detentionMarginPp,
    targetMarginPp,
    status,
  };
}

export interface CompletedMonthStats extends CompletedSemesterStats {
  monthKey: string;
  monthLabel: string;
}

/**
 * Counts monthly attendance within a given month (bounded by semesterStartISO and `now`)
 * using only selected Present/Absent classes (plus always-present Sports/Library);
 * unmarked classes stay Pending and are never counted as Absent.
 */
export function calculateCompletedMonthStats(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  monthKey: string,
  semesterStartISO: string,
  targetPercentage: number = 85,
  now: Date = new Date()
): CompletedMonthStats {
  const [y, m] = monthKey.split('-').map(Number);
  const firstOfMonth = `${monthKey}-01`;
  const lastDayNum = y && m ? new Date(y, m, 0).getDate() : 31;
  const endOfMonth = `${monthKey}-${String(lastDayNum).padStart(2, '0')}`;
  const todayISO = toLocalDateISO(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const startISO = firstOfMonth > semesterStartISO ? firstOfMonth : semesterStartISO;
  const endISO = endOfMonth < todayISO ? endOfMonth : todayISO;

  let attendedPeriods = 0;
  let recordedPresent = 0;
  let recordedAbsent = 0;
  let unmarkedCompleted = 0;

  if (startISO <= endISO) {
    let cursor = startISO;
    let guard = 0;
    while (cursor <= endISO && guard < 40) {
      const periods = getScheduledPeriodsForDate(timetable, cursor);
      for (const p of periods) {
        const st = getPeriodStatus(attendance, cursor, p.id);
        const isPastDay = cursor < todayISO;
        const endMins = parseTimeToMinutes(p.endTime);
        const isEndedToday = cursor === todayISO && endMins >= 0 && nowMins >= endMins;
        const isRecorded = st === 'present' || st === 'absent';

        if (isPastDay || isEndedToday || isRecorded) {
          const effectiveStatus =
            st === 'pending' && isAlwaysPresentPeriod(p) ? 'present' : st;
          if (effectiveStatus === 'present') {
            attendedPeriods += 1;
            if (st === 'present') recordedPresent += 1;
          } else if (effectiveStatus === 'absent') {
            if (st === 'absent') recordedAbsent += 1;
          } else {
            unmarkedCompleted += 1;
          }
        }
      }
      cursor = addDaysISO(cursor, 1);
      guard += 1;
    }
  }

  const completedPeriods = attendedPeriods + recordedAbsent;
  const recordedTotal = recordedPresent + recordedAbsent;
  const percentageOfCompleted =
    completedPeriods > 0 ? (attendedPeriods / completedPeriods) * 100 : 0;
  const percentageOfRecorded =
    recordedTotal > 0 ? (recordedPresent / recordedTotal) * 100 : 0;
  const detentionMarginPp =
    completedPeriods > 0 ? percentageOfCompleted - DETENTION_THRESHOLD : 0;
  const targetMarginPp =
    completedPeriods > 0 ? percentageOfCompleted - targetPercentage : 0;

  let status: OverallStats['status'] = 'no_data';
  if (completedPeriods > 0) {
    if (percentageOfCompleted < DETENTION_THRESHOLD) status = 'detained_risk';
    else if (percentageOfCompleted >= targetPercentage) status = 'optimal';
    else status = 'below_target';
  }

  return {
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    completedPeriods,
    attendedPeriods,
    recordedPresent,
    recordedAbsent,
    recordedTotal,
    unmarkedCompleted,
    percentageOfCompleted,
    percentageOfRecorded,
    detentionMarginPp,
    targetMarginPp,
    status,
  };
}

/**
 * Derives an automatic semester Last Working Day (~4 months after W.e.f DD-MM-YYYY).
 * For W.e.f "30-11-2026", returns "2027-03-31".
 */
export function deriveLastWorkingDayFromEffective(effectiveFrom: string): string {
  const parts = effectiveFrom.trim().split('-').map(Number);
  if (parts.length === 3 && parts[0] <= 31 && parts[2] >= 2000) {
    const [dd, mm, yyyy] = parts;
    const d = new Date(yyyy, mm - 1 + 4, dd);
    // Snap to end of that month for a clean semester boundary
    const endOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return toLocalDateISO(endOfMonth);
  }
  return '2027-03-31';
}

export function parseTimeToMinutes(timeStr: string): number {
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return -1;
  let hours = Number(match[1]);
  const mins = Number(match[2]);
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + mins;
}

export type PeriodLiveState = 'live' | 'upcoming' | 'ended' | 'past_day' | 'future_day';

export function getPeriodLiveState(
  dateISO: string,
  startTime: string,
  endTime: string,
  now: Date = new Date()
): PeriodLiveState {
  const todayISO = toLocalDateISO(now);
  if (dateISO < todayISO) return 'past_day';
  if (dateISO > todayISO) return 'future_day';

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const startMins = parseTimeToMinutes(startTime);
  const endMins = parseTimeToMinutes(endTime);
  if (startMins < 0 || endMins < 0) return 'upcoming';

  if (nowMins >= startMins && nowMins < endMins) return 'live';
  if (nowMins < startMins) return 'upcoming';
  return 'ended';
}

export function attendanceKey(dateISO: string, periodId: string): string {
  return `${dateISO}::${periodId}`;
}

export function getScheduledPeriodsForDate(
  timetable: SectionTimetable,
  dateISO: string
): TimetablePeriod[] {
  const wd = getWeekdayForDateISO(dateISO);
  if (wd === 'SUN') return [];
  return [...(timetable.days[wd] ?? [])].sort((a, b) => a.periodNumber - b.periodNumber);
}

export function isAlwaysPresentPeriod(
  period: Pick<TimetablePeriod, 'abbr' | 'subjectCode'>
): boolean {
  const code = period.subjectCode.toUpperCase();
  const abbr = period.abbr.toUpperCase();
  return code === 'SPORTS' || code === 'LIB' || abbr === 'SPORTS' || abbr === 'LIB';
}

export function getPeriodStatus(
  attendance: StudentAttendanceMap,
  dateISO: string,
  periodId: string
): AttendanceStatus {
  const rec = attendance[attendanceKey(dateISO, periodId)];
  return rec ? rec.status : 'pending';
}

export function getEffectivePeriodStatus(
  attendance: StudentAttendanceMap,
  dateISO: string,
  period: TimetablePeriod,
  now: Date = new Date()
): { status: AttendanceStatus; isDefault: boolean } {
  const rec = attendance[attendanceKey(dateISO, period.id)];
  if (rec) {
    return { status: rec.status, isDefault: false };
  }
  const live = getPeriodLiveState(dateISO, period.startTime, period.endTime, now);
  // Upcoming future dates are never auto-marked
  if (live === 'future_day') {
    return { status: 'pending', isDefault: false };
  }
  if (isAlwaysPresentPeriod(period)) {
    return { status: 'present', isDefault: true };
  }
  // Unmarked classes remain Pending until Present or Absent is explicitly selected
  return { status: 'pending', isDefault: false };
}

export interface OverallStats {
  present: number;
  absent: number;
  total: number;
  percentage: number;
  hasData: boolean;
  points: number;
  marginPp: number;
  detentionMarginPp: number;
  status: 'no_data' | 'optimal' | 'above_target' | 'below_target' | 'detained_risk';
}

export const DETENTION_THRESHOLD = 75;

export function calculateOverallStats(
  attendance: StudentAttendanceMap,
  targetPercentage: number = 85
): OverallStats {
  let present = 0;
  let absent = 0;

  for (const rec of Object.values(attendance)) {
    if (rec.status === 'present') present += 1;
    else if (rec.status === 'absent') absent += 1;
  }

  const total = present + absent;
  const hasData = total > 0;
  const percentage = hasData ? (present / total) * 100 : 0;
  const points = present * 2 - absent * 1;
  const marginPp = hasData ? percentage - targetPercentage : 0;
  const detentionMarginPp = hasData ? percentage - DETENTION_THRESHOLD : 0;

  let status: OverallStats['status'] = 'no_data';
  if (hasData) {
    if (percentage < DETENTION_THRESHOLD) status = 'detained_risk';
    else if (percentage >= targetPercentage) status = 'optimal';
    else status = 'below_target';
  }

  return {
    present,
    absent,
    total,
    percentage,
    hasData,
    points,
    marginPp,
    detentionMarginPp,
    status,
  };
}

export interface MonthlyStats extends OverallStats {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "December 2026"
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export function calculateMonthlyStats(
  attendance: StudentAttendanceMap,
  monthKey: string,
  targetPercentage: number
): MonthlyStats {
  const filtered: StudentAttendanceMap = {};
  const prefix = `${monthKey}-`;
  for (const [key, rec] of Object.entries(attendance)) {
    if (key.startsWith(prefix)) {
      filtered[key] = rec;
    }
  }
  const base = calculateOverallStats(filtered, targetPercentage);
  return {
    ...base,
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
  };
}

export function calculateAllMonthlyBreakdown(
  attendance: StudentAttendanceMap,
  targetPercentage: number
): MonthlyStats[] {
  const months = new Set<string>();
  for (const key of Object.keys(attendance)) {
    const [dateISO] = key.split('::');
    if (dateISO && dateISO.length >= 7) {
      months.add(dateISO.slice(0, 7));
    }
  }
  return Array.from(months)
    .sort((a, b) => b.localeCompare(a))
    .map((m) => calculateMonthlyStats(attendance, m, targetPercentage));
}

export interface SubjectStats {
  subjectCode: string;
  abbr: string;
  subjectName: string;
  faculty?: string;
  presentPeriods: number;
  absentPeriods: number;
  totalPeriods: number;
  attendedSessions: number;
  totalSessions: number;
  percentage: number | null; // null when totalPeriods === 0 ("—")
  marginPp: number | null;
}

export function calculateSubjectMatrix(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  targetPercentage: number
): SubjectStats[] {
  // Collect all official subjects from the section timetable
  const subjectMap = new Map<
    string,
    {
      subjectCode: string;
      abbr: string;
      subjectName: string;
      faculty?: string;
      presentPeriods: number;
      absentPeriods: number;
      // Group by date + sessionKey (labGroupId or periodId)
      sessions: Map<string, { present: number; absent: number }>;
    }
  >();

  for (const s of timetable.subjects) {
    subjectMap.set(s.code, {
      subjectCode: s.code,
      abbr: s.abbr,
      subjectName: s.name,
      faculty: s.faculty,
      presentPeriods: 0,
      absentPeriods: 0,
      sessions: new Map(),
    });
  }

  // Also build a lookup for periodId -> labGroupId from current timetable
  const periodLabLookup = new Map<string, string>();
  for (const dayPeriods of Object.values(timetable.days)) {
    for (const p of dayPeriods) {
      if (p.labGroupId) periodLabLookup.set(p.id, p.labGroupId);
    }
  }

  for (const [key, rec] of Object.entries(attendance)) {
    const [dateISO, periodId] = key.split('::');
    let entry = subjectMap.get(rec.subjectCode);
    if (!entry) {
      entry = {
        subjectCode: rec.subjectCode,
        abbr: rec.abbr,
        subjectName: rec.subjectName,
        presentPeriods: 0,
        absentPeriods: 0,
        sessions: new Map(),
      };
      subjectMap.set(rec.subjectCode, entry);
    }

    if (rec.status === 'present') entry.presentPeriods += 1;
    else entry.absentPeriods += 1;

    const labGroup = periodLabLookup.get(periodId);
    const sessionKey = `${dateISO}::${labGroup ?? periodId}`;
    const sess = entry.sessions.get(sessionKey) ?? { present: 0, absent: 0 };
    if (rec.status === 'present') sess.present += 1;
    else sess.absent += 1;
    entry.sessions.set(sessionKey, sess);
  }

  return Array.from(subjectMap.values()).map((entry) => {
    const totalPeriods = entry.presentPeriods + entry.absentPeriods;
    let totalSessions = 0;
    let attendedSessions = 0;

    for (const sess of entry.sessions.values()) {
      const sessTotal = sess.present + sess.absent;
      if (sessTotal > 0) {
        totalSessions += 1;
        if (sess.present >= Math.ceil(sessTotal / 2)) {
          attendedSessions += 1;
        }
      }
    }

    const percentage = totalPeriods > 0 ? (entry.presentPeriods / totalPeriods) * 100 : null;
    const marginPp = percentage !== null ? percentage - targetPercentage : null;

    return {
      subjectCode: entry.subjectCode,
      abbr: entry.abbr,
      subjectName: entry.subjectName,
      faculty: entry.faculty,
      presentPeriods: entry.presentPeriods,
      absentPeriods: entry.absentPeriods,
      totalPeriods,
      attendedSessions,
      totalSessions,
      percentage,
      marginPp,
    };
  });
}

export interface SemesterCountdown {
  isPast: boolean;
  isToday: boolean;
  daysRemaining: number;
  monthsRemaining: number;
  daysSince: number;
  formattedLastWorkingDay: string;
}

export function calculateSemesterCountdown(
  lastWorkingDayISO: string,
  todayISO: string = toLocalDateISO()
): SemesterCountdown {
  const target = parseLocalDateISO(lastWorkingDayISO);
  const today = parseLocalDateISO(todayISO);
  const diffMs = target.getTime() - today.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const formattedLastWorkingDay = formatShortDate(lastWorkingDayISO);

  if (diffDays < 0) {
    return {
      isPast: true,
      isToday: false,
      daysRemaining: 0,
      monthsRemaining: 0,
      daysSince: Math.abs(diffDays),
      formattedLastWorkingDay,
    };
  }

  if (diffDays === 0) {
    return {
      isPast: false,
      isToday: true,
      daysRemaining: 0,
      monthsRemaining: 0,
      daysSince: 0,
      formattedLastWorkingDay,
    };
  }

  // Approximate calendar months without ever going negative
  let months =
    (target.getFullYear() - today.getFullYear()) * 12 +
    (target.getMonth() - today.getMonth());
  if (target.getDate() < today.getDate()) {
    months = Math.max(0, months - 1);
  }

  return {
    isPast: false,
    isToday: false,
    daysRemaining: diffDays,
    monthsRemaining: months,
    daysSince: 0,
    formattedLastWorkingDay,
  };
}

export interface DailyMissionProgress {
  scheduledCount: number;
  recordedCount: number;
  presentCount: number;
  absentCount: number;
  pointsEarnedToday: number;
  isComplete: boolean;
  isHoliday: boolean;
}

export function calculateDailyMissionProgress(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  dateISO: string
): DailyMissionProgress {
  const scheduled = getScheduledPeriodsForDate(timetable, dateISO);
  if (scheduled.length === 0) {
    return {
      scheduledCount: 0,
      recordedCount: 0,
      presentCount: 0,
      absentCount: 0,
      pointsEarnedToday: 0,
      isComplete: false,
      isHoliday: true,
    };
  }

  let presentCount = 0;
  let absentCount = 0;

  for (const p of scheduled) {
    const st = getPeriodStatus(attendance, dateISO, p.id);
    if (st === 'present') presentCount += 1;
    else if (st === 'absent') absentCount += 1;
  }

  const recordedCount = presentCount + absentCount;
  return {
    scheduledCount: scheduled.length,
    recordedCount,
    presentCount,
    absentCount,
    pointsEarnedToday: presentCount * 2 - absentCount * 1,
    isComplete: recordedCount === scheduled.length,
    isHoliday: false,
  };
}

export interface ProjectionScenario {
  id: string;
  label: string;
  description: string;
  projectedPercentage: number | null; // null => "—"
  projectedPresent: number;
  projectedTotal: number;
}

export function calculateTodayProjections(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  todayISO: string,
  now: Date = new Date()
): ProjectionScenario[] {
  const overall = calculateOverallStats(attendance, 85);
  const scheduledToday = getScheduledPeriodsForDate(timetable, todayISO);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const remainingToday = scheduledToday.filter((p) => {
    const st = getPeriodStatus(attendance, todayISO, p.id);
    if (st !== 'pending') return false;
    const endMins = parseTimeToMinutes(p.endTime);
    return endMins < 0 || nowMins < endMins;
  }).length;

  // Tomorrow scheduled periods
  const tomorrowISO = addDaysISO(todayISO, 1);
  const tomorrowPeriods = getScheduledPeriodsForDate(timetable, tomorrowISO).length;

  // Next week (Mon..Sat of next calendar week)
  const todayDate = parseLocalDateISO(todayISO);
  const dayOfWeek = todayDate.getDay(); // 0=Sun..6=Sat
  const daysUntilNextMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  let nextWeekPeriods = 0;
  for (let i = 0; i < 6; i++) {
    const dISO = addDaysISO(todayISO, daysUntilNextMonday + i);
    nextWeekPeriods += getScheduledPeriodsForDate(timetable, dISO).length;
  }

  const makeScenario = (
    id: string,
    label: string,
    description: string,
    addPresent: number,
    addTotal: number
  ): ProjectionScenario => {
    const projPresent = overall.present + addPresent;
    const projTotal = overall.total + addTotal;
    return {
      id,
      label,
      description,
      projectedPercentage: projTotal > 0 ? (projPresent / projTotal) * 100 : null,
      projectedPresent: projPresent,
      projectedTotal: projTotal,
    };
  };

  const halfAttend = Math.ceil(remainingToday / 2);

  return [
    makeScenario(
      'attend-all-today',
      'Attend all remaining today',
      remainingToday > 0
        ? `Includes ${overall.present}/${overall.total} + ${remainingToday}/${remainingToday} remaining today`
        : `All of today's classes have ended (${overall.present}/${overall.total} semester)`,
      remainingToday,
      remainingToday
    ),
    makeScenario(
      'miss-all-today',
      'Miss all remaining today',
      remainingToday > 0
        ? `Includes ${overall.present}/${overall.total} + 0/${remainingToday} remaining today`
        : `All of today's classes have ended (${overall.present}/${overall.total} semester)`,
      0,
      remainingToday
    ),
    makeScenario(
      'attend-half-today',
      'Attend half of remaining today',
      remainingToday > 0
        ? `Includes ${overall.present}/${overall.total} + ${halfAttend}/${remainingToday} remaining today`
        : `All of today's classes have ended (${overall.present}/${overall.total} semester)`,
      halfAttend,
      remainingToday
    ),
    makeScenario(
      'attend-tomorrow',
      'Attend all scheduled tomorrow',
      `Includes ${overall.present}/${overall.total} + ${tomorrowPeriods} scheduled periods tomorrow`,
      tomorrowPeriods,
      tomorrowPeriods
    ),
    makeScenario(
      'attend-next-week',
      'Attend all scheduled next week',
      `Includes ${overall.present}/${overall.total} + ${nextWeekPeriods} scheduled periods next week`,
      nextWeekPeriods,
      nextWeekPeriods
    ),
  ];
}

export interface SafeBunkSubjectResult {
  subjectCode: string;
  abbr: string;
  subjectName: string;
  recordedPresent: number;
  recordedTotal: number;
  futureScheduled: number;
  safeToMiss: number | null; // null => "—"
  neededToRecover: number;
  note: string;
}

export function countFutureScheduledBySubject(
  timetable: SectionTimetable,
  todayISO: string,
  lastWorkingDayISO: string
): Map<string, number> {
  const counts = new Map<string, number>();
  if (lastWorkingDayISO <= todayISO) return counts;

  let cursor = addDaysISO(todayISO, 1);
  // Safety cap 400 days
  let guard = 0;
  while (cursor <= lastWorkingDayISO && guard < 400) {
    const periods = getScheduledPeriodsForDate(timetable, cursor);
    for (const p of periods) {
      counts.set(p.subjectCode, (counts.get(p.subjectCode) ?? 0) + 1);
    }
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }
  return counts;
}

export function calculateSafeBunksBySubject(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  targetPercentage: number,
  todayISO: string,
  lastWorkingDayISO: string
): SafeBunkSubjectResult[] {
  const matrix = calculateSubjectMatrix(timetable, attendance, targetPercentage);
  const futureMap = countFutureScheduledBySubject(timetable, todayISO, lastWorkingDayISO);
  const hasFutureWindow = lastWorkingDayISO > todayISO;

  return matrix.map((subj) => {
    const futureScheduled = futureMap.get(subj.subjectCode) ?? 0;

    if (!hasFutureWindow || subj.totalPeriods === 0) {
      return {
        subjectCode: subj.subjectCode,
        abbr: subj.abbr,
        subjectName: subj.subjectName,
        recordedPresent: subj.presentPeriods,
        recordedTotal: subj.totalPeriods,
        futureScheduled,
        safeToMiss: null,
        neededToRecover: 0,
        note: !hasFutureWindow
          ? 'Last working day has passed — update it in Profile to project future periods.'
          : 'No attendance recorded for this subject yet — mark classes on Schedule first.',
      };
    }

    const finalTotal = subj.totalPeriods + futureScheduled;
    if (finalTotal === 0) {
      return {
        subjectCode: subj.subjectCode,
        abbr: subj.abbr,
        subjectName: subj.subjectName,
        recordedPresent: subj.presentPeriods,
        recordedTotal: subj.totalPeriods,
        futureScheduled,
        safeToMiss: null,
        neededToRecover: 0,
        note: 'No scheduled periods for this subject.',
      };
    }

    const requiredPresent = Math.ceil((targetPercentage * finalTotal) / 100);
    const maxPossiblePresent = subj.presentPeriods + futureScheduled;

    if (maxPossiblePresent < requiredPresent) {
      return {
        subjectCode: subj.subjectCode,
        abbr: subj.abbr,
        subjectName: subj.subjectName,
        recordedPresent: subj.presentPeriods,
        recordedTotal: subj.totalPeriods,
        futureScheduled,
        safeToMiss: 0,
        neededToRecover: requiredPresent - maxPossiblePresent,
        note: `Cannot reach ${targetPercentage}% even by attending all ${futureScheduled} remaining periods (short by ${requiredPresent - maxPossiblePresent}).`,
      };
    }

    const safeToMiss = maxPossiblePresent - requiredPresent;
    return {
      subjectCode: subj.subjectCode,
      abbr: subj.abbr,
      subjectName: subj.subjectName,
      recordedPresent: subj.presentPeriods,
      recordedTotal: subj.totalPeriods,
      futureScheduled,
      safeToMiss,
      neededToRecover: 0,
      note: `${subj.presentPeriods}/${subj.totalPeriods} attended · +${futureScheduled} upcoming · can miss up to ${safeToMiss} and stay ≥ ${targetPercentage}%.`,
    };
  });
}

export interface HeatmapDay {
  dateISO: string;
  present: number;
  absent: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export function generate18WeekHeatmap(
  attendance: StudentAttendanceMap,
  todayISO: string = toLocalDateISO()
): HeatmapDay[][] {
  // 18 weeks = 126 days ending on todayISO's week Saturday (or todayISO)
  const dailyCounts = new Map<string, { present: number; absent: number }>();
  for (const [key, rec] of Object.entries(attendance)) {
    const [dateISO] = key.split('::');
    const cur = dailyCounts.get(dateISO) ?? { present: 0, absent: 0 };
    if (rec.status === 'present') cur.present += 1;
    else cur.absent += 1;
    dailyCounts.set(dateISO, cur);
  }

  const today = parseLocalDateISO(todayISO);
  // Align end of grid to Saturday of current week
  const endOffset = 6 - today.getDay();
  const gridEndISO = addDaysISO(todayISO, endOffset);
  const totalDays = 18 * 7; // 126 days
  const gridStartISO = addDaysISO(gridEndISO, -(totalDays - 1));

  const weeks: HeatmapDay[][] = [];
  for (let w = 0; w < 18; w++) {
    const col: HeatmapDay[] = [];
    for (let d = 0; d < 7; d++) {
      const dateISO = addDaysISO(gridStartISO, w * 7 + d);
      const counts = dailyCounts.get(dateISO) ?? { present: 0, absent: 0 };
      const total = counts.present + counts.absent;
      let level: HeatmapDay['level'] = 0;
      if (total > 0) {
        const ratio = counts.present / total;
        if (counts.present === 0) level = 1; // Recorded but all absent
        else if (ratio < 0.5) level = 2;
        else if (ratio < 0.85) level = 3;
        else level = 4;
      }
      col.push({
        dateISO,
        present: counts.present,
        absent: counts.absent,
        total,
        level,
      });
    }
    weeks.push(col);
  }

  return weeks;
}

export function generateMassBunkAiInsights(
  overall: OverallStats,
  subjectStats: SubjectStats[],
  targetPercentage: number,
  userRecordedCount?: number
): string[] {
  if (!overall.hasData || userRecordedCount === 0) {
    return ['Attendance insights will appear once your first classes are recorded.'];
  }

  const insights: string[] = [];
  const recordedSubjects = subjectStats.filter((s) => s.totalPeriods > 0 && s.percentage !== null);

  if (overall.status === 'detained_risk') {
    insights.push(
      `Detained risk: your semester attendance is ${overall.percentage.toFixed(1)}%, which is ${Math.abs(overall.detentionMarginPp).toFixed(1)} pp below the 75% detention threshold and ${Math.abs(overall.marginPp).toFixed(1)} pp below your ${targetPercentage}% target.`
    );
  } else if (overall.percentage >= targetPercentage) {
    insights.push(
      `On track: your semester attendance is ${overall.percentage.toFixed(1)}%, ${overall.marginPp.toFixed(1)} pp above your ${targetPercentage}% target (and ${overall.detentionMarginPp.toFixed(1)} pp above the 75% detention line).`
    );
  } else {
    insights.push(
      `Below ${targetPercentage}% target (${overall.percentage.toFixed(1)}%), but ${overall.detentionMarginPp.toFixed(1)} pp above the 75% detention limit.`
    );
  }

  if (recordedSubjects.length > 0) {
    const sorted = [...recordedSubjects].sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0));
    const top = sorted[0];
    const bottom = sorted[sorted.length - 1];
    insights.push(
      `Highest attendance: ${top.abbr} (${top.subjectName}) at ${top.percentage!.toFixed(1)}% (${top.presentPeriods}/${top.totalPeriods} periods).`
    );
    if (sorted.length > 1 && bottom.subjectCode !== top.subjectCode && (bottom.percentage ?? 100) < targetPercentage) {
      insights.push(
        `Needs attention: ${bottom.abbr} (${bottom.subjectName}) is at ${bottom.percentage!.toFixed(1)}% (${bottom.presentPeriods}/${bottom.totalPeriods} periods).`
      );
    }
  }

  insights.push(
    `Engagement score: ${overall.points >= 0 ? `+${overall.points}` : overall.points} points (+2 per Present, -1 per Absent).`
  );

  return insights;
}

export interface AttendanceRecommendation {
  completedPeriods: number;
  attendedPeriods: number;
  currentPercentage: number;
  remainingSemesterPeriods: number;
  maxPossiblePercentage: number;
  neededForTarget: number;
  neededForDetention: number;
  isTargetAchievable: boolean;
  isDetentionClearable: boolean;
  canMissNowForTarget: number;
  canMissSemesterForTarget: number;
  approxDaysForTarget: number;
  approxDaysForDetention: number;
}

/**
 * Exact integer-arithmetic recommendation based on completed semester classes
 * and remaining scheduled periods in the working timetable through lastWorkingDayISO.
 */
export function calculateAttendanceRecommendation(
  timetable: SectionTimetable,
  completedPeriods: number,
  attendedPeriods: number,
  targetPercentage: number,
  lastWorkingDayISO: string,
  now: Date = new Date()
): AttendanceRecommendation {
  const todayISO = toLocalDateISO(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  let remainingSemesterPeriods = 0;
  const todayPeriods = getScheduledPeriodsForDate(timetable, todayISO);
  for (const p of todayPeriods) {
    const endMins = parseTimeToMinutes(p.endTime);
    if (endMins < 0 || nowMins < endMins) {
      remainingSemesterPeriods += 1;
    }
  }
  if (lastWorkingDayISO > todayISO) {
    let cursor = addDaysISO(todayISO, 1);
    let guard = 0;
    while (cursor <= lastWorkingDayISO && guard < 400) {
      remainingSemesterPeriods += getScheduledPeriodsForDate(timetable, cursor).length;
      cursor = addDaysISO(cursor, 1);
      guard += 1;
    }
  }

  const P = attendedPeriods;
  const T = completedPeriods;
  const currentPercentage = T > 0 ? (P / T) * 100 : 0;

  // Exact integer math: 100*(P + x) >= target*(T + x)
  const calcNeeded = (pct: number): number => {
    if (pct >= 100) return T > P ? Infinity : 0;
    const deficit = pct * T - 100 * P;
    if (deficit <= 0) return 0;
    return Math.ceil(deficit / (100 - pct));
  };

  const neededForTarget = calcNeeded(targetPercentage);
  const neededForDetention = calcNeeded(DETENTION_THRESHOLD);

  const canMissNowForTarget =
    targetPercentage > 0 && 100 * P >= targetPercentage * T
      ? Math.floor((100 * P - targetPercentage * T) / targetPercentage)
      : 0;

  const finalTotal = T + remainingSemesterPeriods;
  const maxPossiblePresent = P + remainingSemesterPeriods;
  const maxPossiblePercentage = finalTotal > 0 ? (maxPossiblePresent / finalTotal) * 100 : 0;

  const requiredFinalForTarget = Math.ceil((targetPercentage * finalTotal) / 100);
  const canMissSemesterForTarget = Math.max(0, maxPossiblePresent - requiredFinalForTarget);

  return {
    completedPeriods: T,
    attendedPeriods: P,
    currentPercentage,
    remainingSemesterPeriods,
    maxPossiblePercentage,
    neededForTarget,
    neededForDetention,
    isTargetAchievable: neededForTarget <= remainingSemesterPeriods,
    isDetentionClearable: neededForDetention <= remainingSemesterPeriods,
    canMissNowForTarget,
    canMissSemesterForTarget,
    approxDaysForTarget: neededForTarget > 0 ? Math.ceil(neededForTarget / 7) : 0,
    approxDaysForDetention: neededForDetention > 0 ? Math.ceil(neededForDetention / 7) : 0,
  };
}

export interface WeeklyStats {
  weekNumber: number;
  weekStartISO: string;
  weekEndISO: string;
  label: string;
  isCurrentWeek: boolean;
  completedPeriods: number;
  attendedPeriods: number;
  absentPeriods: number;
  points: number;
  percentage: number;
  status: OverallStats['status'];
}

export function calculateAllWeeklyBreakdown(
  timetable: SectionTimetable,
  attendance: StudentAttendanceMap,
  semesterStartISO: string,
  targetPercentage: number = 85,
  now: Date = new Date()
): WeeklyStats[] {
  const todayISO = toLocalDateISO(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  if (semesterStartISO > todayISO) return [];

  // Group completed periods by Monday-anchored calendar week
  const weekMap = new Map<
    string,
    {
      weekStartISO: string;
      weekEndISO: string;
      completedPeriods: number;
      attendedPeriods: number;
      absentPeriods: number;
    }
  >();

  let cursor = semesterStartISO;
  let guard = 0;
  while (cursor <= todayISO && guard < 400) {
    const d = parseLocalDateISO(cursor);
    const day = d.getDay(); // 0=Sun..6=Sat
    const diffToMon = day === 0 ? -6 : 1 - day;
    const monISO = addDaysISO(cursor, diffToMon);
    const satISO = addDaysISO(monISO, 5);

    const periods = getScheduledPeriodsForDate(timetable, cursor);
    for (const p of periods) {
      const st = getPeriodStatus(attendance, cursor, p.id);
      const isPastDay = cursor < todayISO;
      const endMins = parseTimeToMinutes(p.endTime);
      const isEndedToday = cursor === todayISO && endMins >= 0 && nowMins >= endMins;
      const isRecorded = st === 'present' || st === 'absent';

      if (isPastDay || isEndedToday || isRecorded) {
        const eff = st === 'pending' && isAlwaysPresentPeriod(p) ? 'present' : st;
        if (eff === 'present' || eff === 'absent') {
          const entry = weekMap.get(monISO) ?? {
            weekStartISO: monISO < semesterStartISO ? semesterStartISO : monISO,
            weekEndISO: satISO > todayISO ? todayISO : satISO,
            completedPeriods: 0,
            attendedPeriods: 0,
            absentPeriods: 0,
          };
          entry.completedPeriods += 1;
          if (eff === 'present') entry.attendedPeriods += 1;
          else entry.absentPeriods += 1;
          weekMap.set(monISO, entry);
        }
      }
    }

    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }

  const todayDate = parseLocalDateISO(todayISO);
  const todayDiffToMon = todayDate.getDay() === 0 ? -6 : 1 - todayDate.getDay();
  const currentMonISO = addDaysISO(todayISO, todayDiffToMon);

  const sortedWeeks = Array.from(weekMap.entries()).sort(([a], [b]) => a.localeCompare(b));

  return sortedWeeks
    .map(([monISO, w], idx) => {
      const percentage =
        w.completedPeriods > 0 ? (w.attendedPeriods / w.completedPeriods) * 100 : 0;
      let status: OverallStats['status'] = 'no_data';
      if (w.completedPeriods > 0) {
        if (percentage < DETENTION_THRESHOLD) status = 'detained_risk';
        else if (percentage >= targetPercentage) status = 'optimal';
        else status = 'below_target';
      }
      const startShort = parseLocalDateISO(w.weekStartISO).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      const endShort = parseLocalDateISO(w.weekEndISO).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });

      return {
        weekNumber: idx + 1,
        weekStartISO: w.weekStartISO,
        weekEndISO: w.weekEndISO,
        label: `Week ${idx + 1} (${startShort} – ${endShort})`,
        isCurrentWeek: monISO === currentMonISO,
        completedPeriods: w.completedPeriods,
        attendedPeriods: w.attendedPeriods,
        absentPeriods: w.absentPeriods,
        points: w.attendedPeriods * 2 - w.absentPeriods,
        percentage,
        status,
      };
    })
    .reverse();
}
