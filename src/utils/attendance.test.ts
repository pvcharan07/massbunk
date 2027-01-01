import { describe, expect, it } from 'vitest';
import {
  ALLOWED_ROLL_NUMBERS,
  isValidAllowedRollNumber,
  validateStudentEmail,
} from './rollNumbers';
import {
  buildEffectiveSemesterAttendance,
  calculateAllMonthlyBreakdown,
  calculateAllWeeklyBreakdown,
  calculateAttendanceRecommendation,
  calculateCompletedMonthStats,
  calculateCompletedSemesterStats,
  calculateDailyMissionProgress,
  calculateMonthlyStats,
  calculateOverallStats,
  calculateSafeBunksBySubject,
  calculateSemesterCountdown,
  calculateSubjectMatrix,
  calculateTodayProjections,
  deriveLastWorkingDayFromEffective,
  filterAttendanceFromDate,
  getDaySubmissionLockState,
  getEffectivePeriodStatus,
  getPeriodLiveState,
  getScheduledPeriodsForDate,
  parseEffectiveFromToISO,
} from './attendance';
import { getOfficialTimetable } from '../data/timetables';
import { StudentAttendanceMap } from '../types';

describe('Roll number validation', () => {
  it('generates exact 24HM1A3001..24HM1A30G7 and 25HM5A3001..25HM5A3011 ranges', () => {
    // 99 (01-99) + 60 (A0-F9) + 8 (G0-G7) + 11 (25HM5A3001-11) = 178
    expect(ALLOWED_ROLL_NUMBERS.length).toBe(178);
    expect(isValidAllowedRollNumber('24HM1A3001')).toBe(true);
    expect(isValidAllowedRollNumber('24hm1a3099')).toBe(true);
    expect(isValidAllowedRollNumber('24HM1A30A0')).toBe(true);
    expect(isValidAllowedRollNumber('24HM1A30G7')).toBe(true);
    expect(isValidAllowedRollNumber('24HM1A30G8')).toBe(false);
    expect(isValidAllowedRollNumber('24HM1A30H0')).toBe(false);
    expect(isValidAllowedRollNumber('25HM5A3001')).toBe(true);
    expect(isValidAllowedRollNumber('25HM5A3011')).toBe(true);
    expect(isValidAllowedRollNumber('25HM5A3012')).toBe(false);
    expect(isValidAllowedRollNumber('25HM1A3001')).toBe(false);
  });

  it('allows personal email when paired with an allowed roll number', () => {
    expect(validateStudentEmail('student@gmail.com', '24HM1A3005').valid).toBe(true);
    expect(validateStudentEmail('not-an-email', '24HM1A3005').valid).toBe(false);
    expect(validateStudentEmail('student@gmail.com', '24HM1A30G8').valid).toBe(false);
  });
});

describe('Timetables & attendance math', () => {
  it('returns 0.0% and no division by zero when no periods recorded', () => {
    const stats = calculateOverallStats({}, 75);
    expect(stats.hasData).toBe(false);
    expect(stats.percentage).toBe(0);
    expect(stats.points).toBe(0);
  });

  it('computes +2 present and -1 absent points and ignores pending periods', () => {
    const attendance: StudentAttendanceMap = {
      '2026-12-31::THU-P1': {
        status: 'present',
        updatedAt: '2026-12-31T10:00:00Z',
        subjectCode: '23HPE333a',
        abbr: 'IQC',
        subjectName: 'Introduction to Quantum Computing',
      },
      '2026-12-31::THU-P2': {
        status: 'absent',
        updatedAt: '2026-12-31T11:00:00Z',
        subjectCode: '23HPE0314',
        abbr: 'BDA LAB-2B',
        subjectName: 'Big Data Analytics & Data Visualization Lab (Batch 2B)',
      },
    };
    const stats = calculateOverallStats(attendance, 75);
    expect(stats.total).toBe(2);
    expect(stats.percentage).toBe(50);
    expect(stats.points).toBe(1); // +2 - 1
    expect(stats.marginPp).toBe(-25);
  });

  it('keeps Section B and Section C schedules independent for Thursday 2026-12-31', () => {
    const ttB = getOfficialTimetable('B');
    const ttC = getOfficialTimetable('C');
    const thuB = getScheduledPeriodsForDate(ttB, '2026-12-31');
    const thuC = getScheduledPeriodsForDate(ttC, '2026-12-31');
    expect(thuB[0].abbr).toBe('IQC');
    expect(thuB[1].abbr).toBe('BDA LAB-2B');
    expect(thuC[0].abbr).toBe('DL');
    expect(thuC[1].abbr).toBe('SOFT SKILLS LAB- ECE -E-CLASS');
  });

  it('marks daily mission complete when all scheduled periods are recorded', () => {
    const ttB = getOfficialTimetable('B');
    const thu = getScheduledPeriodsForDate(ttB, '2026-12-31');
    const attendance: StudentAttendanceMap = {};
    for (const p of thu) {
      attendance[`2026-12-31::${p.id}`] = {
        status: 'present',
        updatedAt: '2026-12-31T16:00:00Z',
        subjectCode: p.subjectCode,
        abbr: p.abbr,
        subjectName: p.subjectName,
      };
    }
    const mission = calculateDailyMissionProgress(ttB, attendance, '2026-12-31');
    expect(mission.isComplete).toBe(true);
    expect(mission.pointsEarnedToday).toBe(14);
  });

  it('handles past and future semester countdown without negative months', () => {
    const past = calculateSemesterCountdown('2026-11-11', '2026-12-31');
    expect(past.isPast).toBe(true);
    expect(past.daysSince).toBe(50);
    expect(past.monthsRemaining).toBe(0);

    const future = calculateSemesterCountdown('2027-04-30', '2026-12-31');
    expect(future.isPast).toBe(false);
    expect(future.daysRemaining).toBe(120);
    expect(future.monthsRemaining).toBeGreaterThanOrEqual(3);
  });

  it('calculates projections and safe bunks accurately', () => {
    const ttB = getOfficialTimetable('B');
    const proj = calculateTodayProjections(
      ttB,
      {},
      '2026-12-31',
      new Date(2026, 11, 31, 8, 0) // 8:00 AM before classes start
    );
    expect(proj[0].projectedPercentage).toBe(100);
    expect(proj[1].projectedPercentage).toBe(0);

    const matrix = calculateSubjectMatrix(ttB, {}, 75);
    expect(matrix.every((m) => m.percentage === null)).toBe(true);

    // Unrecorded subjects return null ("—") instead of assuming 100% future attendance
    const unrecordedSafe = calculateSafeBunksBySubject(ttB, {}, 75, '2026-12-31', '2027-01-31');
    const bdaEmpty = unrecordedSafe.find((s) => s.abbr === 'BDA');
    expect(bdaEmpty?.futureScheduled).toBeGreaterThan(0);
    expect(bdaEmpty?.safeToMiss).toBeNull();

    // Once real attendance is recorded for BDA, safeToMiss computes from recorded + future
    const bdaPeriod = ttB.days.FRI.find((p) => p.abbr === 'BDA')!;
    const safe = calculateSafeBunksBySubject(
      ttB,
      {
        [`2026-12-25::${bdaPeriod.id}`]: {
          status: 'present',
          updatedAt: '2026-12-25T15:00:00Z',
          subjectCode: bdaPeriod.subjectCode,
          abbr: bdaPeriod.abbr,
          subjectName: bdaPeriod.subjectName,
        },
      },
      75,
      '2026-12-31',
      '2027-01-31'
    );
    const bda = safe.find((s) => s.abbr === 'BDA');
    expect(bda?.recordedPresent).toBe(1);
    expect(bda?.recordedTotal).toBe(1);
    expect(bda?.safeToMiss).toBeGreaterThan(0);
  });

  it('automatically derives semester end date and live period state from timetable', () => {
    expect(deriveLastWorkingDayFromEffective('30-11-2026')).toBe('2027-03-31');
    const midPeriod = new Date(2026, 11, 31, 9, 30);
    expect(getPeriodLiveState('2026-12-31', '09:10 AM', '10:00 AM', midPeriod)).toBe('live');
    expect(getPeriodLiveState('2026-12-31', '10:00 AM', '10:50 AM', midPeriod)).toBe('upcoming');
    expect(getPeriodLiveState('2026-12-31', '08:00 AM', '09:00 AM', midPeriod)).toBe('ended');
  });

  it('computes monthly attendance stats and multi-month breakdown', () => {
    const attendance: StudentAttendanceMap = {
      '2026-12-01::TUE-P1': {
        status: 'present',
        updatedAt: '2026-12-01T10:00:00Z',
        subjectCode: '23HPE302c',
        abbr: 'PA',
        subjectName: 'Predictive Analytics',
      },
      '2026-12-31::THU-P1': {
        status: 'absent',
        updatedAt: '2026-12-31T10:00:00Z',
        subjectCode: '23HPE333a',
        abbr: 'IQC',
        subjectName: 'Introduction to Quantum Computing',
      },
      '2027-01-02::SAT-P1': {
        status: 'present',
        updatedAt: '2027-01-02T10:00:00Z',
        subjectCode: '23HAC9902',
        abbr: 'IPR',
        subjectName: 'Technical Paper Writing & IPR',
      },
    };
    const dec = calculateMonthlyStats(attendance, '2026-12', 75);
    expect(dec.present).toBe(1);
    expect(dec.total).toBe(2);
    expect(dec.percentage).toBe(50);

    const breakdown = calculateAllMonthlyBreakdown(attendance, 75);
    expect(breakdown.map((b) => b.monthKey)).toEqual(['2027-01', '2026-12']);
    expect(breakdown[0].percentage).toBe(100);
  });

  it('filters overall semester attendance from semester start date (30-11-2026)', () => {
    const semStart = parseEffectiveFromToISO('30-11-2026');
    expect(semStart).toBe('2026-11-30');
    const attendance: StudentAttendanceMap = {
      '2026-11-28::SAT-P1': {
        status: 'absent',
        updatedAt: '2026-11-28T10:00:00Z',
        subjectCode: '23HAC9902',
        abbr: 'IPR',
        subjectName: 'Technical Paper Writing & IPR',
      },
      '2026-11-30::MON-P1': {
        status: 'present',
        updatedAt: '2026-11-30T10:00:00Z',
        subjectCode: '23HOE0202',
        abbr: 'RES',
        subjectName: 'Renewable Energy Sources',
      },
    };
    const semOnly = filterAttendanceFromDate(attendance, semStart);
    const stats = calculateOverallStats(semOnly, 85);
    expect(stats.present).toBe(1);
    expect(stats.total).toBe(1);
    expect(stats.percentage).toBe(100);
    expect(stats.status).toBe('optimal');

    const lowAttendance: StudentAttendanceMap = {
      '2026-12-01::TUE-P1': {
        status: 'present',
        updatedAt: '2026-12-01T10:00:00Z',
        subjectCode: '23HPE302c',
        abbr: 'PA',
        subjectName: 'Predictive Analytics',
      },
      '2026-12-02::WED-P1': {
        status: 'absent',
        updatedAt: '2026-12-02T10:00:00Z',
        subjectCode: '23HPE333a',
        abbr: 'IQC',
        subjectName: 'Introduction to Quantum Computing',
      },
    };
    const detained = calculateOverallStats(lowAttendance, 85);
    expect(detained.percentage).toBe(50);
    expect(detained.status).toBe('detained_risk');
  });

  it('counts selected Present/Absent and auto-present Sports/Library without defaulting unmarked classes to absent', () => {
    const ttB = getOfficialTimetable('B');
    // Nov 30 (Mon, 7 periods) + Dec 1 (Tue, 7 periods) = 14 completed periods
    const attendance: StudentAttendanceMap = {
      '2026-11-30::MON-P1': {
        status: 'present',
        updatedAt: '2026-11-30T10:00:00Z',
        subjectCode: '23HOE0202',
        abbr: 'RES',
        subjectName: 'Renewable Energy Sources',
      },
      '2026-11-30::MON-P2': {
        status: 'present',
        updatedAt: '2026-11-30T11:00:00Z',
        subjectCode: '23HPC3011',
        abbr: 'DL',
        subjectName: 'Deep Learning',
      },
    };
    const res = calculateCompletedSemesterStats(
      ttB,
      attendance,
      '2026-11-30',
      85,
      new Date(2026, 11, 1, 18, 0) // Dec 1 6:00 PM
    );
    expect(res.completedPeriods).toBe(4); // 2 marked present + LIB (Mon) + SPORTS (Tue)
    expect(res.attendedPeriods).toBe(4);
    expect(res.recordedAbsent).toBe(0);
    expect(res.unmarkedCompleted).toBe(10); // remaining 10 unmarked periods stay Pending
    expect(res.percentageOfCompleted).toBe(100);

    const decOnly = calculateCompletedMonthStats(
      ttB,
      attendance,
      '2026-12',
      '2026-11-30',
      85,
      new Date(2026, 11, 1, 18, 0)
    );
    expect(decOnly.completedPeriods).toBe(1); // SPORTS (Tue)
    expect(decOnly.attendedPeriods).toBe(1);
    expect(decOnly.unmarkedCompleted).toBe(6);
  });

  it('allows undo for up to 1 day (24 hours) after submission and locks permanently afterward', () => {
    const submittedAt = '2026-12-31T14:00:00.000Z';
    const withinOneDay = new Date('2027-01-01T13:30:00.000Z'); // 23h 30m later
    const activeUndoState = getDaySubmissionLockState(submittedAt, '2026-12-31', withinOneDay);
    expect(activeUndoState.isSubmitted).toBe(true);
    expect(activeUndoState.canUndo).toBe(true);
    expect(activeUndoState.remainingMs).toBeGreaterThan(0);

    const afterOneDay = new Date('2027-01-01T14:05:00.000Z'); // 24h 5m later
    const expiredUndoState = getDaySubmissionLockState(submittedAt, '2026-12-31', afterOneDay);
    expect(expiredUndoState.isSubmitted).toBe(true);
    expect(expiredUndoState.canUndo).toBe(false);
    expect(expiredUndoState.remainingMs).toBe(0);
  });

  it('never marks upcoming or future classes as auto-absent', () => {
    const ttB = getOfficialTimetable('B');
    const p1 = ttB.days.MON[0]; // 09:10 AM - 10:00 AM
    const p7 = ttB.days.MON[6]; // 03:00 PM - 03:50 PM
    const morningBeforeP7 = new Date(2026, 11, 31, 9, 30); // Dec 31 09:30 AM

    // Upcoming period later today stays pending, never auto-absent
    expect(getEffectivePeriodStatus({}, '2026-12-31', p7, morningBeforeP7)).toEqual({
      status: 'pending',
      isDefault: false,
    });
    // Future date stays pending, even for P1 or SPORTS/LIB
    expect(getEffectivePeriodStatus({}, '2027-01-02', p1, morningBeforeP7)).toEqual({
      status: 'pending',
      isDefault: false,
    });
    const lib = ttB.days.MON[3];
    expect(getEffectivePeriodStatus({}, '2027-01-02', lib, morningBeforeP7)).toEqual({
      status: 'pending',
      isDefault: false,
    });
  });

  it('keeps unmarked classes Pending until Present or Absent is explicitly selected', () => {
    const ttB = getOfficialTimetable('B');
    const p1 = ttB.days.MON[0]; // 09:10 AM - 10:00 AM
    const afterP1 = new Date(2026, 11, 31, 10, 5); // 10:05 AM on Dec 31
    const pastUnmarked = getEffectivePeriodStatus({}, '2026-12-30', p1, afterP1);
    expect(pastUnmarked).toEqual({ status: 'pending', isDefault: false });

    const todayEndedUnmarked = getEffectivePeriodStatus({}, '2026-12-31', p1, afterP1);
    expect(todayEndedUnmarked).toEqual({ status: 'pending', isDefault: false });

    const changedToPresent = getEffectivePeriodStatus(
      {
        '2026-12-31::MON-P1': {
          status: 'present',
          updatedAt: '2026-12-31T10:05:00Z',
          subjectCode: p1.subjectCode,
          abbr: p1.abbr,
          subjectName: p1.subjectName,
        },
      },
      '2026-12-31',
      p1,
      afterP1
    );
    expect(changedToPresent).toEqual({ status: 'present', isDefault: false });

    const effective = buildEffectiveSemesterAttendance(
      ttB,
      {},
      '2026-11-30',
      '2027-03-31',
      new Date(2026, 11, 1, 18, 0)
    );
    expect(Object.keys(effective).length).toBe(2); // only LIB + SPORTS
    expect(Object.values(effective).filter((r) => r.status === 'absent').length).toBe(0);
    expect(Object.values(effective).filter((r) => r.status === 'present').length).toBe(2);
  });

  it('computes exact integer-arithmetic consecutive classes recommendation without float rounding bugs', () => {
    const ttB = getOfficialTimetable('B');
    // 14 / 17 = 82.35%; attending 3 more gives 17 / 20 = 85.0% exactly
    const rec = calculateAttendanceRecommendation(
      ttB,
      17,
      14,
      85,
      '2027-03-31',
      new Date(2026, 11, 31, 18, 0)
    );
    expect(rec.neededForTarget).toBe(3);
    expect(rec.neededForDetention).toBe(0);
    expect(rec.isTargetAchievable).toBe(true);

    // 7 / 14 = 50%; for 75% need (75*14 - 700)/25 = 14 classes -> 21/28 = 75%
    // for 85% need (85*14 - 700)/15 = 490/15 = 33 classes -> 40/47 = 85.1%
    const lowRec = calculateAttendanceRecommendation(
      ttB,
      14,
      7,
      85,
      '2027-03-31',
      new Date(2026, 11, 31, 18, 0)
    );
    expect(lowRec.neededForDetention).toBe(14);
    expect(lowRec.neededForTarget).toBe(33);
  });

  it('marks Sports and Library as Present at any time by default', () => {
    const ttB = getOfficialTimetable('B');
    const lib = ttB.days.MON[3]; // LIB
    const sports = ttB.days.TUE[6]; // SPORTS
    const anyTime = new Date(2026, 11, 31, 8, 0);

    expect(getEffectivePeriodStatus({}, '2026-12-31', lib, anyTime)).toEqual({
      status: 'present',
      isDefault: true,
    });
    expect(getEffectivePeriodStatus({}, '2026-12-31', sports, anyTime)).toEqual({
      status: 'present',
      isDefault: true,
    });

    const effective = buildEffectiveSemesterAttendance(
      ttB,
      {},
      '2026-11-30',
      '2027-03-31',
      new Date(2026, 11, 1, 18, 0)
    );
    expect(effective['2026-11-30::MON-P4']?.status).toBe('present'); // LIB
    expect(effective['2026-12-01::TUE-P7']?.status).toBe('present'); // SPORTS
    expect(effective['2026-11-30::MON-P1']).toBeUndefined(); // RES stays unmarked/pending
  });

  it('computes weekly attendance breakdown from semester start without unmarked absents', () => {
    const ttB = getOfficialTimetable('B');
    const weeks = calculateAllWeeklyBreakdown(
      ttB,
      {},
      '2026-11-30',
      85,
      new Date(2026, 11, 10, 18, 0) // Dec 10 (Week 2)
    );
    expect(weeks.length).toBe(2);
    expect(weeks[0].isCurrentWeek).toBe(true);
    expect(weeks[1].weekNumber).toBe(1);
    expect(weeks[1].completedPeriods).toBe(2); // Only LIB + SPORTS when no classes marked
    expect(weeks[1].absentPeriods).toBe(0);
  });
});
