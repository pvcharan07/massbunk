import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CalendarCheck,
  CalendarClock,
  CalendarSearch,
  CheckCircle2,
  Clock,
  Flame,
  History,
  ListFilter,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { SectionTimetable, StudentStore } from '../types';
import {
  buildEffectiveSemesterAttendance,
  calculateAllMonthlyBreakdown,
  calculateAllWeeklyBreakdown,
  calculateAttendanceRecommendation,
  calculateCompletedMonthStats,
  calculateCompletedSemesterStats,
  calculateDailyMissionProgress,
  calculateOverallStats,
  calculateSafeBunksBySubject,
  calculateSemesterCountdown,
  calculateSubjectMatrix,
  formatDisplayDate,
  formatShortDate,
  generate18WeekHeatmap,
  generateMassBunkAiInsights,
  getEffectivePeriodStatus,
  getPeriodLiveState,
  getScheduledPeriodsForDate,
  parseEffectiveFromToISO,
  toLocalDateISO,
} from '../utils/attendance';

interface HomeDashboardProps {
  store: StudentStore;
  timetable: SectionTimetable;
  onSendFeedback: (message: string) => Promise<void> | void;
  onMarkMessagesRead?: () => void;
  onGoToSchedule: () => void;
  onGoToProfile: () => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = React.memo(({
  store,
  timetable,
  onSendFeedback,
  onMarkMessagesRead,
  onGoToSchedule,
  onGoToProfile,
}) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => {
      const next = new Date();
      setNow((prev) => {
        const prevDay = toLocalDateISO(prev);
        const nextDay = toLocalDateISO(next);
        const hr = next.getHours();
        // Avoid mid-scroll re-renders outside class hours unless the calendar day flips
        if (prevDay !== nextDay || (hr >= 8 && hr <= 17)) {
          return next;
        }
        return prev;
      });
    }, 60000);
    return () => clearInterval(id);
  }, []);

  const todayISO = toLocalDateISO(now);
  const currentTimeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSaved, setFeedbackSaved] = useState(false);
  const [heatmapRefreshCount, setHeatmapRefreshCount] = useState(0);
  const [historyFilter, setHistoryFilter] = useState<'today' | 'all' | 'present' | 'absent' | 'upcoming'>('today');
  const [historyDateSearch, setHistoryDateSearch] = useState('');
  const [simAttend, setSimAttend] = useState(0);
  const [simMiss, setSimMiss] = useState(0);
  const historyListRef = useRef<HTMLDivElement | null>(null);
  const todayHistoryRef = useRef<HTMLDivElement | null>(null);

  const { profile, attendance } = store;

  const currentMonthKey = todayISO.slice(0, 7);
  const semesterStartISO = useMemo(
    () => parseEffectiveFromToISO(timetable.effectiveFrom),
    [timetable.effectiveFrom]
  );

  const semesterAttendance = useMemo(
    () =>
      buildEffectiveSemesterAttendance(
        timetable,
        attendance,
        semesterStartISO,
        profile.lastWorkingDay,
        now
      ),
    [timetable, attendance, semesterStartISO, profile.lastWorkingDay, now]
  );

  const overall = useMemo(
    () => calculateOverallStats(semesterAttendance, profile.targetPercentage),
    [semesterAttendance, profile.targetPercentage]
  );

  const completedSem = useMemo(
    () =>
      calculateCompletedSemesterStats(
        timetable,
        semesterAttendance,
        semesterStartISO,
        profile.targetPercentage,
        now
      ),
    [timetable, semesterAttendance, semesterStartISO, profile.targetPercentage, now]
  );

  const currentMonthCompleted = useMemo(
    () =>
      calculateCompletedMonthStats(
        timetable,
        semesterAttendance,
        currentMonthKey,
        semesterStartISO,
        profile.targetPercentage,
        now
      ),
    [timetable, semesterAttendance, currentMonthKey, semesterStartISO, profile.targetPercentage, now]
  );

  const monthlyBreakdown = useMemo(
    () => calculateAllMonthlyBreakdown(semesterAttendance, profile.targetPercentage),
    [semesterAttendance, profile.targetPercentage]
  );

  const weeklyBreakdown = useMemo(
    () =>
      calculateAllWeeklyBreakdown(
        timetable,
        attendance,
        semesterStartISO,
        profile.targetPercentage,
        now
      ),
    [timetable, attendance, semesterStartISO, profile.targetPercentage, now]
  );

  const currentWeekStats = useMemo(
    () => weeklyBreakdown.find((w) => w.isCurrentWeek) ?? weeklyBreakdown[0] ?? null,
    [weeklyBreakdown]
  );

  const subjectMatrix = useMemo(
    () => calculateSubjectMatrix(timetable, semesterAttendance, profile.targetPercentage),
    [timetable, semesterAttendance, profile.targetPercentage]
  );

  const countdown = useMemo(
    () => calculateSemesterCountdown(profile.lastWorkingDay, todayISO),
    [profile.lastWorkingDay, todayISO]
  );

  const dailyMission = useMemo(
    () => calculateDailyMissionProgress(timetable, attendance, todayISO),
    [timetable, attendance, todayISO]
  );

  const todayPeriods = useMemo(
    () => getScheduledPeriodsForDate(timetable, todayISO),
    [timetable, todayISO]
  );

  const safeBunks = useMemo(
    () =>
      calculateSafeBunksBySubject(
        timetable,
        semesterAttendance,
        profile.targetPercentage,
        todayISO,
        profile.lastWorkingDay
      ),
    [timetable, semesterAttendance, profile.targetPercentage, todayISO, profile.lastWorkingDay]
  );

  const userRecordedCount = useMemo(
    () => Object.keys(attendance).length,
    [attendance]
  );

  const insights = useMemo(
    () =>
      generateMassBunkAiInsights(
        overall,
        subjectMatrix,
        profile.targetPercentage,
        userRecordedCount
      ),
    [overall, subjectMatrix, profile.targetPercentage, userRecordedCount]
  );

  const heatmap = useMemo(() => {
    void heatmapRefreshCount;
    return generate18WeekHeatmap(semesterAttendance, todayISO);
  }, [semesterAttendance, todayISO, heatmapRefreshCount]);

  // Every scheduled class from semester start (30 Nov 2026) through semester end (lastWorkingDay)
  const attendanceHistory = useMemo(() => {
    const days: Array<{
      dateISO: string;
      isToday: boolean;
      isFuture: boolean;
      items: Array<{
        periodId: string;
        status: 'present' | 'absent' | 'pending' | 'upcoming';
        isDefault: boolean;
        abbr: string;
        subjectName: string;
        timeLabel: string;
      }>;
      present: number;
      absent: number;
      pending: number;
      upcoming: number;
    }> = [];

    const endISO =
      profile.lastWorkingDay >= semesterStartISO ? profile.lastWorkingDay : todayISO;
    let cursor = semesterStartISO;
    let guard = 0;
    while (cursor <= endISO && guard < 400) {
      const matchesDate = historyDateSearch
        ? cursor === historyDateSearch
        : historyFilter === 'today'
        ? cursor === todayISO
        : true;
      if (matchesDate) {
        const scheduled = getScheduledPeriodsForDate(timetable, cursor);
        if (scheduled.length > 0) {
          const isFuture = cursor > todayISO;
          const isToday = cursor === todayISO;
          const allItems = scheduled.map((p) => {
            const { status: effStatus, isDefault } = getEffectivePeriodStatus(
              attendance,
              cursor,
              p,
              now
            );
            const status: 'present' | 'absent' | 'pending' | 'upcoming' = isFuture
              ? 'upcoming'
              : effStatus;
            return {
              periodId: p.id,
              status,
              isDefault,
              abbr: p.abbr,
              subjectName: p.subjectName,
              timeLabel: `P${p.periodNumber} · ${p.startTime}–${p.endTime}`,
            };
          });

          const present = allItems.filter((i) => i.status === 'present').length;
          const absent = allItems.filter((i) => i.status === 'absent').length;
          const pending = allItems.filter((i) => i.status === 'pending').length;
          const upcoming = allItems.filter((i) => i.status === 'upcoming').length;

          const filteredItems =
            historyFilter === 'all' || historyFilter === 'today'
              ? allItems
              : allItems.filter((i) => i.status === historyFilter);

          if (filteredItems.length > 0) {
            days.push({
              dateISO: cursor,
              isToday,
              isFuture,
              items: filteredItems,
              present,
              absent,
              pending,
              upcoming,
            });
          }
        }
      }
      const next = new Date(
        Number(cursor.slice(0, 4)),
        Number(cursor.slice(5, 7)) - 1,
        Number(cursor.slice(8, 10)) + 1
      );
      cursor = toLocalDateISO(next);
      guard += 1;
    }

    return days;
  }, [attendance, timetable, semesterStartISO, profile.lastWorkingDay, todayISO, historyFilter, historyDateSearch, now]);

  const scrolledAllOnceRef = useRef(false);
  useEffect(() => {
    if (historyFilter !== 'all' || historyDateSearch) {
      scrolledAllOnceRef.current = false;
      return;
    }
    if (!scrolledAllOnceRef.current && historyListRef.current && todayHistoryRef.current) {
      scrolledAllOnceRef.current = true;
      const container = historyListRef.current;
      const target = todayHistoryRef.current;
      requestAnimationFrame(() => {
        container.scrollTop = target.offsetTop;
      });
    }
  }, [historyFilter, historyDateSearch, attendanceHistory.length]);

  // Exact integer-arithmetic semester recommendation based on completed + remaining scheduled classes
  const recommendation = useMemo(
    () =>
      calculateAttendanceRecommendation(
        timetable,
        completedSem.completedPeriods,
        completedSem.attendedPeriods,
        profile.targetPercentage,
        profile.lastWorkingDay,
        now
      ),
    [
      timetable,
      completedSem.completedPeriods,
      completedSem.attendedPeriods,
      profile.targetPercentage,
      profile.lastWorkingDay,
      now,
    ]
  );

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profile.messagingBlocked || !feedbackText.trim()) return;
    try {
      await onSendFeedback(feedbackText);
      setFeedbackText('');
      setFeedbackSaved(true);
      setTimeout(() => setFeedbackSaved(false), 3000);
    } catch {
      // Toast error handled by parent
    }
  };

  return (
    <div className="container">
      {/* Top Attendance Status Alert */}
      {completedSem.completedPeriods > 0 && (
        <div
          role="alert"
          className={`alert ${
            completedSem.status === 'detained_risk'
              ? 'alert-error'
              : completedSem.status === 'below_target'
              ? 'alert-warn'
              : 'alert-success'
          }`}
          style={{ fontWeight: 600, alignItems: 'center' }}
        >
          {completedSem.status === 'detained_risk' ? (
            <ShieldAlert size={20} style={{ flexShrink: 0 }} />
          ) : completedSem.status === 'below_target' ? (
            <AlertTriangle size={20} style={{ flexShrink: 0 }} />
          ) : (
            <CheckCircle2 size={20} style={{ flexShrink: 0 }} />
          )}
          <div style={{ flex: 1 }}>
            {completedSem.percentageOfCompleted < 60 ? (
              <>
                <strong>CRITICAL — TOO LOW ATTENDANCE ({completedSem.percentageOfCompleted.toFixed(1)}%):</strong>{' '}
                Severely below the 75% detention limit!{' '}
                {recommendation.isDetentionClearable ? (
                  <>
                    Attend the next <span className="mono">{recommendation.neededForDetention}</span>{' '}
                    consecutive classes (~{recommendation.approxDaysForDetention} days) continuously to clear 75%
                  </>
                ) : (
                  <>
                    Even attending all {recommendation.remainingSemesterPeriods} remaining classes reaches{' '}
                    <span className="mono">{recommendation.maxPossiblePercentage.toFixed(1)}%</span>
                  </>
                )}
                {recommendation.isTargetAchievable
                  ? `, and ${recommendation.neededForTarget} consecutive classes (~${recommendation.approxDaysForTarget} days) to reach ${profile.targetPercentage}%.`
                  : '.'}
              </>
            ) : completedSem.status === 'detained_risk' ? (
              <>
                <strong>DETENTION ALERT — LOW ATTENDANCE ({completedSem.percentageOfCompleted.toFixed(1)}%):</strong>{' '}
                Below the 75% detention threshold!{' '}
                {recommendation.isDetentionClearable ? (
                  <>
                    Attend the next <span className="mono">{recommendation.neededForDetention}</span>{' '}
                    consecutive classes (~{recommendation.approxDaysForDetention} days) to clear 75%
                  </>
                ) : (
                  <>
                    Max possible with {recommendation.remainingSemesterPeriods} remaining classes is{' '}
                    <span className="mono">{recommendation.maxPossiblePercentage.toFixed(1)}%</span>
                  </>
                )}
                {recommendation.isTargetAchievable
                  ? ` (${recommendation.neededForTarget} classes for ${profile.targetPercentage}% target).`
                  : '.'}
              </>
            ) : completedSem.status === 'below_target' ? (
              <>
                <strong>ATTENDANCE WARNING ({completedSem.percentageOfCompleted.toFixed(1)}%):</strong>{' '}
                Above 75% detention line, below {profile.targetPercentage}% target.{' '}
                {recommendation.isTargetAchievable ? (
                  <>
                    Attend <span className="mono">{recommendation.neededForTarget}</span> consecutive
                    classes (~{recommendation.approxDaysForTarget} days) continuously to reach{' '}
                    {profile.targetPercentage}%.
                  </>
                ) : (
                  <>
                    Attending all {recommendation.remainingSemesterPeriods} remaining classes reaches{' '}
                    <span className="mono">{recommendation.maxPossiblePercentage.toFixed(1)}%</span>.
                  </>
                )}
              </>
            ) : (
              <>
                <strong>ON TRACK ({completedSem.percentageOfCompleted.toFixed(1)}%):</strong>{' '}
                Above {profile.targetPercentage}% target! Can miss{' '}
                <span className="mono">{recommendation.canMissNowForTarget}</span> period(s) right now
                (up to <span className="mono">{recommendation.canMissSemesterForTarget}</span> across remaining semester).
              </>
            )}
          </div>
        </div>
      )}

      {/* Greeting + Notice Board */}
      <div className="card hero-glass">
        <div className="card-header" style={{ marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
              {formatDisplayDate(todayISO)} · <span className="mono">{currentTimeStr}</span> (Auto)
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 22, fontWeight: 800 }}>
              Hello, {profile.name}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-primary">Section {profile.section} · AI&amp;DS</span>
            <span className="badge badge-neutral mono">{profile.rollNumber}</span>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 12,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div className="badge badge-primary badge-wrap" style={{ padding: '7px 12px', fontSize: 12.5 }}>
            <Sparkles size={14} style={{ flexShrink: 0 }} />
            <span>Notice Board: &ldquo;Small Steps. Big Achievements&rdquo;</span>
          </div>
          <div className="badge badge-pending badge-wrap" style={{ padding: '7px 12px', fontSize: 12.5 }}>
            <ShieldAlert size={14} style={{ flexShrink: 0 }} />
            <span>Stay above 85% attendance!</span>
          </div>
        </div>
      </div>

      {/* Separate KPI Cards: Overall (Semester), This Month, and This Week */}
      <div className="grid-3">
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                OVERALL ATTENDANCE (SEMESTER)
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                From {formatShortDate(semesterStartISO)} (Sem Start)
              </div>
            </div>
            <span className="badge badge-primary mono">Target {profile.targetPercentage}%</span>
          </div>
          <div className="mono" style={{ fontSize: 32, fontWeight: 800, margin: '8px 0 6px' }}>
            {completedSem.percentageOfCompleted.toFixed(1)}%
          </div>
          {completedSem.completedPeriods === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              No marked classes since {formatShortDate(semesterStartISO)} yet · Target{' '}
              {profile.targetPercentage}% · Detention &lt;75%
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: 'var(--surface-muted)',
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(100, Math.max(0, completedSem.percentageOfCompleted))}%`,
                    height: '100%',
                    background:
                      completedSem.status === 'detained_risk'
                        ? 'var(--rose)'
                        : completedSem.status === 'below_target'
                        ? 'var(--amber)'
                        : 'var(--emerald)',
                  }}
                />
                <div
                  title="Detention threshold (75%)"
                  style={{
                    position: 'absolute',
                    left: '75%',
                    top: 0,
                    bottom: 0,
                    width: 2,
                    background: 'var(--rose)',
                  }}
                />
                <div
                  title={`Target (${profile.targetPercentage}%)`}
                  style={{
                    position: 'absolute',
                    left: `${Math.min(99, profile.targetPercentage)}%`,
                    top: 0,
                    bottom: 0,
                    width: 2,
                    background: 'var(--primary)',
                  }}
                />
              </div>
              <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                {completedSem.attendedPeriods} Attended / {completedSem.completedPeriods} Marked classes · Target {profile.targetPercentage}% · Detention &lt;75%
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Present: {completedSem.attendedPeriods} · Absent: {completedSem.recordedAbsent}
                {completedSem.unmarkedCompleted > 0
                  ? ` · Pending: ${completedSem.unmarkedCompleted}`
                  : ''}
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span
                  className={`badge ${
                    completedSem.status === 'detained_risk'
                      ? 'badge-absent'
                      : completedSem.status === 'below_target'
                      ? 'badge-pending'
                      : 'badge-present'
                  }`}
                >
                  {completedSem.status === 'detained_risk' ? (
                    <>
                      <AlertTriangle size={12} /> Detained (&lt;75%) · {completedSem.detentionMarginPp.toFixed(1)} pp
                    </>
                  ) : completedSem.status === 'below_target' ? (
                    <>
                      <AlertTriangle size={12} /> Below {profile.targetPercentage}% target ({completedSem.targetMarginPp.toFixed(1)} pp)
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={12} /> +{completedSem.targetMarginPp.toFixed(1)} pp above {profile.targetPercentage}% target
                    </>
                  )}
                </span>
                {completedSem.status === 'detained_risk' && (
                  <span className="badge badge-pending mono">
                    {completedSem.targetMarginPp.toFixed(1)} pp vs {profile.targetPercentage}% target
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                THIS MONTH ({currentMonthCompleted.monthLabel.toUpperCase()})
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                Completed vs Attended this month
              </div>
            </div>
            <span className="badge badge-neutral mono">{currentMonthCompleted.monthKey}</span>
          </div>
          <div className="mono" style={{ fontSize: 32, fontWeight: 800, margin: '8px 0 6px' }}>
            {currentMonthCompleted.percentageOfCompleted.toFixed(1)}%
          </div>
          {currentMonthCompleted.completedPeriods === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              No marked classes this month yet
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: 'var(--surface-muted)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(100, Math.max(0, currentMonthCompleted.percentageOfCompleted))}%`,
                    height: '100%',
                    background:
                      currentMonthCompleted.status === 'detained_risk'
                        ? 'var(--rose)'
                        : currentMonthCompleted.status === 'below_target'
                        ? 'var(--amber)'
                        : 'var(--emerald)',
                  }}
                />
              </div>
              <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                {currentMonthCompleted.attendedPeriods} Attended / {currentMonthCompleted.completedPeriods} Marked classes
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Present: {currentMonthCompleted.attendedPeriods} · Absent: {currentMonthCompleted.recordedAbsent}
                {currentMonthCompleted.unmarkedCompleted > 0
                  ? ` · Pending: ${currentMonthCompleted.unmarkedCompleted}`
                  : ''}
              </span>
              <span
                className={`badge ${
                  currentMonthCompleted.status === 'detained_risk'
                    ? 'badge-absent'
                    : currentMonthCompleted.status === 'below_target'
                    ? 'badge-pending'
                    : 'badge-present'
                }`}
              >
                {currentMonthCompleted.status === 'detained_risk'
                  ? `Detained (<75%) · ${currentMonthCompleted.detentionMarginPp.toFixed(1)} pp`
                  : currentMonthCompleted.status === 'below_target'
                  ? `Below ${profile.targetPercentage}% target (${currentMonthCompleted.targetMarginPp.toFixed(1)} pp)`
                  : `+${currentMonthCompleted.targetMarginPp.toFixed(1)} pp above ${profile.targetPercentage}% target`}
              </span>
            </div>
          )}
        </div>

        {/* Dedicated This Week Card */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                THIS WEEK
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                {currentWeekStats ? currentWeekStats.label : 'Weekly Attendance'}
              </div>
            </div>
            <span className="badge badge-neutral mono">
              {currentWeekStats ? `Week ${currentWeekStats.weekNumber}` : 'Week'}
            </span>
          </div>
          <div className="mono" style={{ fontSize: 32, fontWeight: 800, margin: '8px 0 6px' }}>
            {currentWeekStats ? `${currentWeekStats.percentage.toFixed(1)}%` : '0.0%'}
          </div>
          {!currentWeekStats || currentWeekStats.completedPeriods === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              No marked classes this week yet
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: 'var(--surface-muted)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(100, Math.max(0, currentWeekStats.percentage))}%`,
                    height: '100%',
                    background:
                      currentWeekStats.status === 'detained_risk'
                        ? 'var(--rose)'
                        : currentWeekStats.status === 'below_target'
                        ? 'var(--amber)'
                        : 'var(--emerald)',
                  }}
                />
              </div>
              <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                {currentWeekStats.attendedPeriods} Attended / {currentWeekStats.completedPeriods} Marked classes
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                Present: {currentWeekStats.attendedPeriods} · Absent: {currentWeekStats.absentPeriods} ·{' '}
                {currentWeekStats.points >= 0 ? `+${currentWeekStats.points}` : currentWeekStats.points} pts
              </span>
              <span
                className={`badge ${
                  currentWeekStats.status === 'detained_risk'
                    ? 'badge-absent'
                    : currentWeekStats.status === 'below_target'
                    ? 'badge-pending'
                    : 'badge-present'
                }`}
              >
                {currentWeekStats.status === 'detained_risk'
                  ? `Detained (<75%) · ${(currentWeekStats.percentage - 75).toFixed(1)} pp`
                  : currentWeekStats.status === 'below_target'
                  ? `Below ${profile.targetPercentage}% target (${(currentWeekStats.percentage - profile.targetPercentage).toFixed(1)} pp)`
                  : `+${(currentWeekStats.percentage - profile.targetPercentage).toFixed(1)} pp above ${profile.targetPercentage}% target`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Secondary KPI Row */}
      <div className="grid-3">

        <div className="card">
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            ATTENDANCE POINTS
          </div>
          <div className="mono" style={{ fontSize: 28, fontWeight: 800, margin: '6px 0 4px' }}>
            {overall.points >= 0 ? `+${overall.points}` : overall.points}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            +2 per Present · -1 per Absent
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            SEMESTER COUNTDOWN
          </div>
          {countdown.isPast ? (
            <>
              <div style={{ fontSize: 18, fontWeight: 800, margin: '6px 0 4px', color: 'var(--amber)' }}>
                Ended ({countdown.daysSince}d ago)
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Configured last day: {countdown.formattedLastWorkingDay}.{' '}
                <button
                  type="button"
                  onClick={onGoToProfile}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--primary)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                    textDecoration: 'underline',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Calendar size={12} /> Update date
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="mono" style={{ fontSize: 24, fontWeight: 800, margin: '6px 0 4px' }}>
                {countdown.daysRemaining} days
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                ~{countdown.monthsRemaining} mo remaining · Ends {countdown.formattedLastWorkingDay}
              </div>
            </>
          )}
        </div>

        <div className="card">
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            TODAY CLASSES
          </div>
          {dailyMission.isHoliday ? (
            <>
              <div style={{ fontSize: 18, fontWeight: 800, margin: '6px 0 4px' }}>Holiday</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                No classes scheduled today.
              </div>
            </>
          ) : (
            <>
              <div className="mono" style={{ fontSize: 24, fontWeight: 800, margin: '6px 0 4px' }}>
                {dailyMission.recordedCount}/{dailyMission.scheduledCount}
              </div>
              <span
                className={`badge ${
                  dailyMission.isComplete ? 'badge-present' : 'badge-pending'
                }`}
              >
                {dailyMission.isComplete ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                {dailyMission.isComplete ? 'All Marked' : 'In Progress'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Safe Bunk Calculator + Daily Missions */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <TrendingUp size={18} color="var(--primary)" /> Safe Bunk Calculator
            </h3>
            <span className="badge badge-neutral mono">Target: {profile.targetPercentage}%</span>
          </div>
          {userRecordedCount === 0 ? (
            <div className="alert alert-info">
              <Clock size={16} />
              <span>Projections will appear once your first classes are marked on Schedule.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                className={`alert ${
                  completedSem.percentageOfCompleted >= profile.targetPercentage
                    ? 'alert-success'
                    : 'alert-warn'
                }`}
              >
                {completedSem.percentageOfCompleted >= profile.targetPercentage ? (
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                ) : (
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {completedSem.percentageOfCompleted >= profile.targetPercentage ? (
                    <>
                      <div>
                        Based on completed semester classes ({completedSem.attendedPeriods}/
                        {completedSem.completedPeriods}), you can miss{' '}
                        <strong className="mono">{recommendation.canMissNowForTarget}</strong>{' '}
                        period(s) right now and stay ≥ {profile.targetPercentage}%.
                      </div>
                      <div style={{ fontSize: 12 }}>
                        Across the remaining{' '}
                        <strong className="mono">{recommendation.remainingSemesterPeriods}</strong>{' '}
                        semester classes, you can miss up to{' '}
                        <strong className="mono">{recommendation.canMissSemesterForTarget}</strong>{' '}
                        total periods and finish ≥ {profile.targetPercentage}%.
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <strong>For {profile.targetPercentage}% Target:</strong>{' '}
                        {recommendation.isTargetAchievable ? (
                          <>
                            Attend the next{' '}
                            <strong className="mono">{recommendation.neededForTarget}</strong>{' '}
                            consecutive classes (~{recommendation.approxDaysForTarget} working days)
                            continuously to reach {profile.targetPercentage}%.
                          </>
                        ) : (
                          <>
                            Need <strong className="mono">{recommendation.neededForTarget}</strong>{' '}
                            consecutive classes, but only{' '}
                            <strong className="mono">{recommendation.remainingSemesterPeriods}</strong>{' '}
                            classes remain this semester (max possible:{' '}
                            <strong className="mono">
                              {recommendation.maxPossiblePercentage.toFixed(1)}%
                            </strong>
                            ).
                          </>
                        )}
                      </div>
                      {recommendation.neededForDetention > 0 && (
                        <div style={{ fontSize: 12 }}>
                          <strong>For 75% Detention Line:</strong>{' '}
                          {recommendation.isDetentionClearable ? (
                            <>
                              Attend the next{' '}
                              <strong className="mono">{recommendation.neededForDetention}</strong>{' '}
                              consecutive classes (~{recommendation.approxDaysForDetention} working
                              days) continuously to clear 75%.
                            </>
                          ) : (
                            <>
                              Need{' '}
                              <strong className="mono">{recommendation.neededForDetention}</strong>{' '}
                              classes, which exceeds the{' '}
                              <strong className="mono">
                                {recommendation.remainingSemesterPeriods}
                              </strong>{' '}
                              remaining classes this semester.
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Interactive What-If Safe Bunk Simulator */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: 10,
                  background: 'var(--surface-muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>
                    What-If Simulator (Next Classes)
                  </span>
                  <span className="mono" style={{ fontSize: 13, fontWeight: 800 }}>
                    Projected:{' '}
                    {(
                      ((completedSem.attendedPeriods + simAttend) /
                        Math.max(1, completedSem.completedPeriods + simAttend + simMiss)) *
                      100
                    ).toFixed(1)}
                    % ({completedSem.attendedPeriods + simAttend}/
                    {completedSem.completedPeriods + simAttend + simMiss})
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <span>Attend:</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label="Decrease attend count"
                      onClick={() => setSimAttend((v) => Math.max(0, v - 1))}
                    >
                      <Minus size={13} />
                    </button>
                    <strong className="mono">{simAttend}</strong>
                    <button
                      type="button"
                      className="btn btn-sm btn-present"
                      aria-label="Increase attend count"
                      onClick={() => setSimAttend((v) => v + 1)}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <span>Miss (Bunk):</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label="Decrease miss count"
                      onClick={() => setSimMiss((v) => Math.max(0, v - 1))}
                    >
                      <Minus size={13} />
                    </button>
                    <strong className="mono">{simMiss}</strong>
                    <button
                      type="button"
                      className="btn btn-sm btn-absent"
                      aria-label="Increase miss count"
                      onClick={() => setSimMiss((v) => v + 1)}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  {(simAttend > 0 || simMiss > 0) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSimAttend(0);
                        setSimMiss(0);
                      }}
                    >
                      <RotateCcw size={13} /> Reset
                    </button>
                  )}
                </div>
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Per-subject future allowance (through {countdown.formattedLastWorkingDay}):
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                {safeBunks.map((sb) => (
                  <div
                    key={sb.subjectCode}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'var(--surface-muted)',
                      fontSize: 12,
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong>{sb.abbr}</strong> · {sb.subjectName}{' '}
                      <span className="mono" style={{ color: 'var(--text-muted)' }}>
                        ({sb.recordedPresent}/{sb.recordedTotal} · +{sb.futureScheduled} left)
                      </span>
                    </div>
                    <span
                      className="mono"
                      style={{
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        color:
                          sb.safeToMiss === null
                            ? 'var(--text-muted)'
                            : sb.neededToRecover > 0
                            ? 'var(--rose)'
                            : sb.safeToMiss === 0
                            ? 'var(--amber)'
                            : 'var(--emerald)',
                      }}
                    >
                      {sb.safeToMiss === null
                        ? '—'
                        : sb.neededToRecover > 0
                        ? `Short by ${sb.neededToRecover}`
                        : `${sb.safeToMiss} safe`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Flame size={18} /> Today Classes
            </h3>
            <button type="button" className="btn btn-sm btn-primary" onClick={onGoToSchedule}>
              Mark on Schedule
            </button>
          </div>
          {todayPeriods.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              No classes scheduled for today ({timetable.branchLabel}).
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                }}
              >
                <span>
                  Earned today:{' '}
                  <strong className="mono" style={{ color: 'var(--text)' }}>
                    {dailyMission.pointsEarnedToday >= 0
                      ? `+${dailyMission.pointsEarnedToday}`
                      : dailyMission.pointsEarnedToday}{' '}
                    pts
                  </strong>{' '}
                  (+2 Present · -1 Absent)
                </span>
                <span className="mono" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                  {dailyMission.recordedCount}/{dailyMission.scheduledCount} marked
                </span>
              </div>

              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: 'var(--surface-muted)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${
                      dailyMission.scheduledCount > 0
                        ? Math.min(100, (dailyMission.recordedCount / dailyMission.scheduledCount) * 100)
                        : 0
                    }%`,
                    height: '100%',
                    background: dailyMission.isComplete ? 'var(--emerald)' : 'var(--primary)',
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {todayPeriods.map((p, idx) => {
                  const { status: effStatus, isDefault } = getEffectivePeriodStatus(
                    attendance,
                    todayISO,
                    p,
                    now
                  );
                  const liveState = getPeriodLiveState(todayISO, p.startTime, p.endTime, now);
                  const showLunchBefore = p.periodNumber === 5 && idx > 0;
                  return (
                    <React.Fragment key={p.id}>
                      {showLunchBefore && (
                        <div
                          style={{
                            textAlign: 'center',
                            padding: '5px 8px',
                            borderRadius: 8,
                            background: 'var(--surface-muted)',
                            color: 'var(--text-muted)',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        >
                          Lunch Break · 12:30 PM – 01:20 PM
                        </div>
                      )}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 10,
                          border:
                            liveState === 'live'
                              ? '2px solid var(--primary)'
                              : '1px solid var(--border)',
                          background:
                            liveState === 'live' ? 'var(--primary-soft)' : 'var(--surface-muted)',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              P{p.periodNumber} · {p.startTime}–{p.endTime}
                            </span>
                            {liveState === 'live' && (
                              <span className="badge badge-primary" style={{ fontSize: 10 }}>
                                Live Now
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 1 }}>
                            {p.abbr}{' '}
                            <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--text-secondary)' }}>
                              · {p.subjectName}
                            </span>
                          </div>
                        </div>
                        <div style={{ flexShrink: 0 }}>
                          {effStatus === 'present' ? (
                            <span className="badge badge-present">
                              {isDefault ? 'Present (Auto +2)' : 'Present (+2)'}
                            </span>
                          ) : effStatus === 'absent' ? (
                            <span className="badge badge-absent">Absent (-1)</span>
                          ) : (
                            <span className="badge badge-pending">Pending</span>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Weekly Attendance Summary */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <CalendarClock size={18} color="var(--primary)" /> Weekly Attendance Summary
          </h3>
          <span className="badge badge-neutral">
            {weeklyBreakdown.length} week{weeklyBreakdown.length === 1 ? '' : 's'}
          </span>
        </div>
        {weeklyBreakdown.length === 0 ? (
          <div className="alert alert-info">
            <span>Weekly attendance totals will appear once classes are completed.</span>
          </div>
        ) : (
          <div className="grid-3">
            {weeklyBreakdown.map((w) => (
              <div
                key={w.weekStartISO}
                style={{
                  border: w.isCurrentWeek ? '2px solid var(--primary)' : '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 12,
                  background: w.isCurrentWeek ? 'var(--primary-soft)' : 'transparent',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                    {w.label}{' '}
                    {w.isCurrentWeek && (
                      <span className="badge badge-primary" style={{ marginLeft: 4, fontSize: 10 }}>
                        This Week
                      </span>
                    )}
                  </div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {w.attendedPeriods} / {w.completedPeriods} classes · {w.absentPeriods} Absent ·{' '}
                    {w.points >= 0 ? `+${w.points}` : w.points} pts
                  </div>
                </div>
                <span
                  className={`badge ${
                    w.status === 'detained_risk'
                      ? 'badge-absent'
                      : w.status === 'below_target'
                      ? 'badge-pending'
                      : 'badge-present'
                  } mono`}
                >
                  {w.percentage.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Monthly Attendance Breakdown */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <CalendarClock size={18} color="var(--primary)" /> Monthly Attendance Summary
          </h3>
          <span className="badge badge-neutral">
            Overall: {overall.percentage.toFixed(1)}% ({overall.present}/{overall.total})
          </span>
        </div>
        {monthlyBreakdown.length === 0 ? (
          <div className="alert alert-info">
            <span>Monthly attendance totals will appear once your first classes are recorded.</span>
          </div>
        ) : (
          <div className="grid-3">
            {monthlyBreakdown.map((m) => (
              <div
                key={m.monthKey}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{m.monthLabel}</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {m.present} / {m.total} periods · {m.points >= 0 ? `+${m.points}` : m.points} pts
                  </div>
                </div>
                <span
                  className={`badge ${
                    m.status === 'detained_risk'
                      ? 'badge-absent'
                      : m.status === 'below_target'
                      ? 'badge-pending'
                      : 'badge-present'
                  } mono`}
                >
                  {m.percentage.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MassBunk AI Insights + 18-Week Heatmap */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Award size={18} color="var(--primary)" /> MassBunk AI Insights
            </h3>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            {insights.map((line, i) => (
              <li key={i} style={{ color: 'var(--text-secondary)' }}>
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <CalendarClock size={18} color="var(--emerald)" /> 18-Week Attendance Heatmap
            </h3>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setHeatmapRefreshCount((c) => c + 1)}
            >
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
          {!overall.hasData || userRecordedCount === 0 ? (
            <div className="alert alert-info">
              <span>No attendance records yet. Mark classes on Schedule to populate your 18-week heatmap.</span>
            </div>
          ) : (
            <>
              <div className="heatmap-grid" aria-label="18-week attendance heatmap">
                {heatmap.map((week, wIdx) => (
                  <div key={wIdx} className="heatmap-col">
                    {week.map((day) => (
                      <div
                        key={day.dateISO}
                        className={`heatmap-cell heatmap-l${day.level}`}
                        title={`${day.dateISO}: ${day.present} Present, ${day.absent} Absent`}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
                <span>No data</span>
                <span className="heatmap-cell heatmap-l0" />
                <span>All absent</span>
                <span className="heatmap-cell heatmap-l1" />
                <span>&lt;50%</span>
                <span className="heatmap-cell heatmap-l2" />
                <span>50–84%</span>
                <span className="heatmap-cell heatmap-l3" />
                <span>85%+</span>
                <span className="heatmap-cell heatmap-l4" />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Subject Matrix */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <BookOpen size={18} color="var(--primary)" /> Subject Matrix · Section {profile.section}
          </h3>
          <span className="badge badge-neutral">{subjectMatrix.length} subjects</span>
        </div>
        <div className="grid-3">
          {subjectMatrix.map((s) => (
            <div
              key={s.subjectCode}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{s.subjectName}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {s.abbr} · {s.subjectCode}
                  </div>
                </div>
                <div className="mono" style={{ fontWeight: 800, fontSize: 16 }}>
                  {s.percentage === null ? '—' : `${s.percentage.toFixed(1)}%`}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)' }}>
                <span>
                  Sessions: <strong className="mono">{s.attendedSessions}/{s.totalSessions}</strong>
                </span>
                <span>
                  Periods: <strong className="mono">{s.presentPeriods}/{s.totalPeriods}</strong>
                </span>
              </div>
              {s.faculty && (
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.faculty}</div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Full Semester Classes Attendance History + Date Calendar Search */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <History size={18} color="var(--primary)" /> Attendance History (From{' '}
              {formatShortDate(semesterStartISO)})
            </h3>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              Every scheduled class from semester start ({formatShortDate(semesterStartISO)}) to{' '}
              semester end ({formatShortDate(profile.lastWorkingDay)})
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 12,
                border: '1px solid var(--border-strong)',
                background: 'var(--surface-muted)',
                cursor: 'pointer',
              }}
            >
              <Calendar size={15} color="var(--icon-accent)" style={{ flexShrink: 0 }} />
              <input
                type="date"
                className="mono"
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text)',
                  fontSize: 12,
                  outline: 'none',
                  colorScheme: 'inherit',
                  padding: '2px 0',
                }}
                min={semesterStartISO}
                max={profile.lastWorkingDay}
                value={historyDateSearch}
                onChange={(e) => setHistoryDateSearch(e.target.value)}
                aria-label="Search attendance history by date"
              />
            </label>
            {historyDateSearch && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setHistoryDateSearch('')}
              >
                <CalendarSearch size={13} /> All Dates
              </button>
            )}
            {(['today', 'all', 'present', 'absent', 'upcoming'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn btn-sm ${historyFilter === f ? 'btn-primary' : ''}`}
                onClick={() => setHistoryFilter(f)}
              >
                {f === 'today' ? (
                  <>
                    <CalendarCheck size={13} /> Today
                  </>
                ) : f === 'all' ? (
                  <>
                    <ListFilter size={13} /> All
                  </>
                ) : f === 'present' ? (
                  <>
                    <CheckCircle2 size={13} /> Present
                  </>
                ) : f === 'absent' ? (
                  <>
                    <XCircle size={13} /> Absent
                  </>
                ) : (
                  <>
                    <Clock size={13} /> Upcoming
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
        {attendanceHistory.length === 0 ? (
          <div className="alert alert-info">
            <span>
              No classes match{historyDateSearch ? ` date ${historyDateSearch}` : ''}
              {historyFilter !== 'all' ? ` with status "${historyFilter}"` : ''}.
            </span>
          </div>
        ) : (
          <div
            ref={historyListRef}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              ...(historyFilter === 'today' && !historyDateSearch
                ? {}
                : {
                    maxHeight: 460,
                    overflowY: 'auto',
                    overscrollBehavior: 'auto',
                  }),
              position: 'relative',
            }}
          >
            {attendanceHistory.map((day) => (
              <div
                key={day.dateISO}
                ref={day.isToday ? todayHistoryRef : undefined}
                style={{
                  border: day.isToday ? '2px solid var(--primary)' : '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 12,
                  background: day.isToday ? 'var(--primary-soft)' : 'var(--surface-muted)',
                  contentVisibility: 'auto',
                  containIntrinsicSize: 'auto 220px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <strong style={{ fontSize: 13 }}>
                    {formatDisplayDate(day.dateISO)}{' '}
                    {day.isToday && (
                      <span className="badge badge-primary" style={{ marginLeft: 6 }}>
                        Today
                      </span>
                    )}
                    {day.isFuture && (
                      <span className="badge badge-neutral" style={{ marginLeft: 6 }}>
                        Upcoming
                      </span>
                    )}
                  </strong>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {day.isFuture
                      ? `${day.upcoming} Scheduled`
                      : `${day.present} Present · ${day.absent} Absent · ${day.pending} Pending`}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {day.items.map((item) => (
                    <div
                      key={`${day.dateISO}::${item.periodId}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        fontSize: 12,
                      }}
                    >
                      <div>
                        <span className="mono" style={{ color: 'var(--text-muted)' }}>
                          {item.timeLabel}
                        </span>{' '}
                        <strong>{item.abbr}</strong> · {item.subjectName}
                      </div>
                      {item.status === 'present' ? (
                        <span className="badge badge-present">
                          {item.isDefault ? 'Present (Auto +2)' : 'Present (+2)'}
                        </span>
                      ) : item.status === 'absent' ? (
                        <span className="badge badge-absent">Absent (-1)</span>
                      ) : item.status === 'upcoming' ? (
                        <span className="badge badge-neutral">Scheduled</span>
                      ) : (
                        <span className="badge badge-pending">Pending</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Feedback & Admin Messages Box */}
      <div className="card" id="student-messages-box">
        <div className="card-header">
          <h3 className="card-title">
            <MessageSquare size={18} color="var(--primary)" /> Have something to tell us?
          </h3>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {(store.adminMessages ?? []).some((m) => !m.isRead) && (
              <span className="badge badge-primary mono">
                {(store.adminMessages ?? []).filter((m) => !m.isRead).length} New Reply
              </span>
            )}
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {feedbackText.length}/500
            </span>
          </div>
        </div>
        {profile.messagingBlocked ? (
          <div className="alert alert-error" style={{ marginBottom: 10 }}>
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Sending messages has been blocked by Admin due to unnecessary messages. You can still
              view Admin messages and replies below until Admin unblocks your account.
            </span>
          </div>
        ) : null}
        <form onSubmit={handleFeedbackSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <textarea
            className="textarea"
            rows={3}
            maxLength={500}
            disabled={Boolean(profile.messagingBlocked)}
            placeholder={
              profile.messagingBlocked
                ? 'Messaging blocked by Admin.'
                : 'Share feedback about timetable accuracy, bugs, or feature requests (max 500 characters)...'
            }
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value.slice(0, 500))}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {feedbackSaved ? (
              <span style={{ color: 'var(--emerald)', fontSize: 13, fontWeight: 600 }}>
                Feedback sent &amp; synced with Admin!
              </span>
            ) : profile.messagingBlocked ? (
              <span style={{ fontSize: 12, color: 'var(--rose)', fontWeight: 600 }}>
                Messaging blocked by Admin
              </span>
            ) : (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Synced for {profile.rollNumber} ({store.feedback.length} sent)
              </span>
            )}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={Boolean(profile.messagingBlocked) || !feedbackText.trim()}
            >
              <Send size={14} /> Send
            </button>
          </div>
        </form>

        {((store.adminMessages?.length ?? 0) > 0 || store.feedback.length > 0) && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Admin Messages &amp; Your Feedbacks
              </strong>
              {(store.adminMessages ?? []).some((m) => !m.isRead) && onMarkMessagesRead && (
                <button type="button" className="btn btn-sm" onClick={onMarkMessagesRead}>
                  <CheckCircle2 size={13} /> Mark all read
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(store.adminMessages ?? [])
                .filter((m) => !m.feedbackId)
                .map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: m.isRead ? '1px solid var(--border)' : '1.5px solid var(--primary)',
                      background: m.isRead ? 'var(--surface-muted)' : 'var(--primary-soft)',
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span className="badge badge-primary">Admin Message</span>
                        {!m.isRead && <span className="badge badge-present">New</span>}
                      </div>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {new Date(m.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div>{m.message}</div>
                  </div>
                ))}

              {store.feedback.map((fb) => {
                const threadReplies = (store.adminMessages ?? []).filter(
                  (m) => m.feedbackId === fb.id
                );
                return (
                  <div
                    key={fb.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--surface-muted)',
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span className="badge badge-neutral">Your Feedback</span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {new Date(fb.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div>{fb.message}</div>
                    {threadReplies.length > 0 ? (
                      threadReplies.map((rep) => (
                        <div
                          key={rep.id}
                          style={{
                            marginTop: 8,
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: rep.isRead
                              ? '1px solid var(--border-strong)'
                              : '1.5px solid var(--primary)',
                            background: 'var(--primary-soft)',
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 2, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                              <strong style={{ color: 'var(--badge-primary-text)' }}>Admin Reply</strong>
                              {!rep.isRead && <span className="badge badge-present">New</span>}
                            </div>
                            <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              {new Date(rep.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div>{rep.message}</div>
                        </div>
                      ))
                    ) : fb.adminReply ? (
                      <div
                        style={{
                          marginTop: 8,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-strong)',
                          background: 'var(--primary-soft)',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 2 }}>
                          <strong style={{ color: 'var(--badge-primary-text)' }}>Admin Reply</strong>
                          {fb.adminRepliedAt && (
                            <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              {new Date(fb.adminRepliedAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <div>{fb.adminReply}</div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
