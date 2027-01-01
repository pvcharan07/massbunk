import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Edit3,
  Lock,
  RotateCcw,
  Send,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { LUNCH_BREAK } from '../data/timetables';
import { AttendanceStatus, SectionTimetable, StudentStore, TimetablePeriod } from '../types';
import {
  addDaysISO,
  attendanceKey,
  buildEffectiveSemesterAttendance,
  calculateCompletedSemesterStats,
  calculateMonthlyStats,
  calculateSafeBunksBySubject,
  calculateTodayProjections,
  formatDisplayDate,
  getDaySubmissionLockState,
  getEffectivePeriodStatus,
  getPeriodLiveState,
  getScheduledPeriodsForDate,
  parseEffectiveFromToISO,
  parseLocalDateISO,
  toLocalDateISO,
} from '../utils/attendance';
import { TimetableEditor } from './TimetableEditor';
import { WeeklyTimetableGrid } from './WeeklyTimetableGrid';

interface SchedulePageProps {
  store: StudentStore;
  timetable: SectionTimetable;
  onMarkAttendance: (period: TimetablePeriod, dateISO: string, status: AttendanceStatus) => void;
  onMarkAllPeriods: (
    periods: TimetablePeriod[],
    dateISO: string,
    status: 'present' | 'absent'
  ) => void;
  onSubmitDay: (
    dateISO: string,
    records: Array<{
      periodId: string;
      status: 'present' | 'absent';
      subjectCode: string;
      abbr: string;
      subjectName: string;
    }>
  ) => void;
  onUndoSubmitDay: (dateISO: string) => void;
  onUpdateTimetable: (updated: SectionTimetable) => void;
}

export const SchedulePage: React.FC<SchedulePageProps> = ({
  store,
  timetable,
  onMarkAttendance,
  onMarkAllPeriods,
  onSubmitDay,
  onUndoSubmitDay,
  onUpdateTimetable,
}) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => {
      const next = new Date();
      setNow((prev) => {
        const prevDay = toLocalDateISO(prev);
        const nextDay = toLocalDateISO(next);
        const hr = next.getHours();
        if (prevDay !== nextDay || (hr >= 8 && hr <= 17)) {
          return next;
        }
        return prev;
      });
    }, 60000);
    return () => clearInterval(id);
  }, []);

  const todayISO = toLocalDateISO(now);
  const [selectedDateISO, setSelectedDateISO] = useState(todayISO);
  const [viewMonth, setViewMonth] = useState(() => {
    const d = parseLocalDateISO(todayISO);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [showEditor, setShowEditor] = useState(false);

  const isFutureDate = selectedDateISO > todayISO;
  const scheduledPeriods = useMemo(
    () => getScheduledPeriodsForDate(timetable, selectedDateISO),
    [timetable, selectedDateISO]
  );

  const semesterStartISO = useMemo(
    () => parseEffectiveFromToISO(timetable.effectiveFrom),
    [timetable.effectiveFrom]
  );
  const semesterAttendance = useMemo(
    () =>
      buildEffectiveSemesterAttendance(
        timetable,
        store.attendance,
        semesterStartISO,
        store.profile.lastWorkingDay,
        now
      ),
    [timetable, store.attendance, semesterStartISO, store.profile.lastWorkingDay, now]
  );

  const submissionState = useMemo(
    () => getDaySubmissionLockState(store.submissions?.[selectedDateISO], selectedDateISO, now),
    [store.submissions, selectedDateISO, now]
  );
  const allMarkedForSelectedDay =
    scheduledPeriods.length > 0 &&
    scheduledPeriods.every(
      (p) => getEffectivePeriodStatus(store.attendance, selectedDateISO, p, now).status !== 'pending'
    );
  const allPresentSelectedDay =
    scheduledPeriods.length > 0 &&
    scheduledPeriods.every(
      (p) => getEffectivePeriodStatus(store.attendance, selectedDateISO, p, now).status === 'present'
    );
  const allAbsentSelectedDay =
    scheduledPeriods.length > 0 &&
    scheduledPeriods.every(
      (p) => getEffectivePeriodStatus(store.attendance, selectedDateISO, p, now).status === 'absent'
    );
  const dayCounts = scheduledPeriods.reduce(
    (acc, p) => {
      const st = getEffectivePeriodStatus(store.attendance, selectedDateISO, p, now).status;
      if (st === 'present') acc.present += 1;
      else if (st === 'absent') acc.absent += 1;
      else acc.pending += 1;
      return acc;
    },
    { present: 0, absent: 0, pending: 0 }
  );
  const undoHoursLeft = Math.floor(submissionState.remainingMs / (1000 * 60 * 60));
  const undoMinsLeft = Math.ceil((submissionState.remainingMs % (1000 * 60 * 60)) / (1000 * 60));
  const hasSavedDraftForSelectedDay = scheduledPeriods.some(
    (p) => Boolean(store.attendance[attendanceKey(selectedDateISO, p.id)])
  );
  const isPeriodEditingLocked = isFutureDate || submissionState.isSubmitted;

  const semesterOverall = useMemo(
    () =>
      calculateCompletedSemesterStats(
        timetable,
        semesterAttendance,
        semesterStartISO,
        store.profile.targetPercentage,
        now
      ),
    [timetable, semesterAttendance, semesterStartISO, store.profile.targetPercentage, now]
  );

  const projections = useMemo(
    () => calculateTodayProjections(timetable, semesterAttendance, todayISO, now),
    [timetable, semesterAttendance, todayISO, now]
  );

  const safeBunks = useMemo(
    () =>
      calculateSafeBunksBySubject(
        timetable,
        semesterAttendance,
        store.profile.targetPercentage,
        todayISO,
        store.profile.lastWorkingDay
      ),
    [
      timetable,
      semesterAttendance,
      store.profile.targetPercentage,
      todayISO,
      store.profile.lastWorkingDay,
    ]
  );

  const selectDate = (iso: string) => {
    setSelectedDateISO(iso);
    const d = parseLocalDateISO(iso);
    setViewMonth({ year: d.getFullYear(), month: d.getMonth() });
  };

  // Build month calendar cells
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewMonth.year, viewMonth.month, 1);
    const startDay = firstOfMonth.getDay(); // 0=Sun
    const startDate = new Date(viewMonth.year, viewMonth.month, 1 - startDay);
    const cells: Array<{ iso: string; dayNum: number; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      cells.push({
        iso: toLocalDateISO(d),
        dayNum: d.getDate(),
        inMonth: d.getMonth() === viewMonth.month,
      });
    }
    return cells;
  }, [viewMonth]);

  const monthTitle = new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const viewMonthKey = `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}`;
  const viewMonthStats = useMemo(
    () => calculateMonthlyStats(store.attendance, viewMonthKey, store.profile.targetPercentage),
    [store.attendance, viewMonthKey, store.profile.targetPercentage]
  );

  const changeMonth = (delta: number) => {
    setViewMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const morningPeriods = scheduledPeriods.filter((p) => p.periodNumber <= 4);
  const afternoonPeriods = scheduledPeriods.filter((p) => p.periodNumber >= 5);

  const renderPeriodRow = (p: TimetablePeriod) => {
    const { status, isDefault } = getEffectivePeriodStatus(
      store.attendance,
      selectedDateISO,
      p,
      now
    );
    const liveState = getPeriodLiveState(selectedDateISO, p.startTime, p.endTime, now);
    return (
      <div
        key={p.id}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          borderRadius: 12,
          border: liveState === 'live' ? '2px solid var(--primary)' : '1px solid var(--border)',
          background:
            liveState === 'live'
              ? 'var(--primary-soft)'
              : p.needsReview
              ? 'var(--amber-soft)'
              : 'var(--surface)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
              P{p.periodNumber} · {p.startTime} – {p.endTime}
            </span>
            <span className="badge badge-neutral mono">{p.abbr}</span>
            {p.isLabBlock && <span className="badge badge-primary">Lab</span>}
            {liveState === 'live' && <span className="badge badge-primary">Live Now</span>}
            {p.needsReview && (
              <span className="badge badge-pending">
                <AlertTriangle size={12} /> Needs Review
              </span>
            )}
          </div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{p.subjectName}</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Code: {p.subjectCode}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {status === 'present' && (
            <span className="badge badge-present">
              <CheckCircle2 size={13} /> {isDefault ? 'Present (Auto)' : 'Present'}
            </span>
          )}
          {status === 'absent' && (
            <span className="badge badge-absent">
              <XCircle size={13} /> {isDefault ? 'Absent (Default)' : 'Absent'}
            </span>
          )}
          {status === 'pending' && (
            <span className={isFutureDate ? 'badge badge-neutral' : 'badge badge-pending'}>
              <Clock size={13} /> {isFutureDate ? 'Upcoming' : 'Pending'}
            </span>
          )}

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              disabled={isPeriodEditingLocked}
              className={`btn btn-sm btn-present ${status === 'present' ? 'active' : ''}`}
              onClick={() => onMarkAttendance(p, selectedDateISO, 'present')}
            >
              <CheckCircle2 size={13} /> Present
            </button>
            <button
              type="button"
              disabled={isPeriodEditingLocked}
              className={`btn btn-sm btn-absent ${status === 'absent' ? 'active' : ''}`}
              onClick={() => onMarkAttendance(p, selectedDateISO, 'absent')}
            >
              <XCircle size={13} /> Absent
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
            Schedule · Section {timetable.section}
          </h2>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {timetable.branchLabel} · Room {timetable.roomNo} · W.e.f {timetable.effectiveFrom} ·{' '}
            <strong className="mono">
              Overall (Sem): {semesterOverall.percentageOfCompleted.toFixed(1)}% (
              {semesterOverall.attendedPeriods}/{semesterOverall.completedPeriods} completed)
            </strong>
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowEditor((v) => !v)}>
          <Edit3 size={15} /> {showEditor ? 'Hide Timetable Editor' : 'Edit Section Timetable'}
        </button>
      </div>

      {showEditor && (
        <TimetableEditor
          timetable={timetable}
          lastWorkingDay={store.profile.lastWorkingDay}
          onUpdate={onUpdateTimetable}
          onClose={() => setShowEditor(false)}
        />
      )}

      {/* Full Weekly Timetable (MON–SAT) */}
      <WeeklyTimetableGrid timetable={timetable} todayISO={todayISO} now={now} />

      {/* Calendar + Selected Day */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <CalendarIcon size={18} color="var(--primary)" /> {monthTitle}
              </h3>
              <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                Month: {viewMonthStats.hasData ? `${viewMonthStats.percentage.toFixed(1)}% (${viewMonthStats.present}/${viewMonthStats.total})` : '0.0% (0/0)'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" className="btn btn-sm" onClick={() => changeMonth(-1)} aria-label="Previous month">
                <ChevronLeft size={15} />
              </button>
              <button type="button" className="btn btn-sm" onClick={() => changeMonth(1)} aria-label="Next month">
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => selectDate(addDaysISO(todayISO, -1))}>
              <ChevronLeft size={13} /> Yesterday
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => selectDate(todayISO)}>
              <CalendarCheck size={13} /> Today
            </button>
            <button type="button" className="btn btn-sm" onClick={() => selectDate(addDaysISO(todayISO, 1))}>
              Tomorrow <ChevronRight size={13} />
            </button>
          </div>

          <div className="calendar-grid" style={{ marginBottom: 6 }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                {d}
              </div>
            ))}
          </div>
          <div className="calendar-grid">
            {calendarDays.map((c) => {
              const hasRecords = Object.keys(store.attendance).some((k) => k.startsWith(`${c.iso}::`));
              return (
                <button
                  key={c.iso}
                  type="button"
                  onClick={() => selectDate(c.iso)}
                  className={`calendar-day ${c.iso === selectedDateISO ? 'selected' : ''} ${
                    c.iso === todayISO ? 'today' : ''
                  } ${!c.inMonth ? 'other-month' : ''}`}
                >
                  <span>{c.dayNum}</span>
                  {hasRecords && (
                    <span
                      className="calendar-dot"
                      style={{
                        background: c.iso === selectedDateISO ? '#fff' : 'var(--emerald)',
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Schedule */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">{formatDisplayDate(selectedDateISO)}</h3>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {isFutureDate
                  ? 'Upcoming date — classes are scheduled only (never auto-absent).'
                  : submissionState.isSubmitted
                  ? submissionState.canUndo
                    ? `Submitted & added to real attendance. Undo available for up to 1 day (${undoHoursLeft}h ${undoMinsLeft}m left).`
                    : '1-day undo window ended — submitted attendance is permanently locked.'
                  : 'Quick-select All Present / All Absent or mark each class, then click Submit at the bottom.'}
              </div>
            </div>
            {isFutureDate ? (
              <span className="badge badge-neutral">
                <Lock size={12} /> Upcoming Date
              </span>
            ) : submissionState.isSubmitted ? (
              <span className="badge badge-present">
                <Lock size={12} /> {submissionState.canUndo ? 'Submitted (Undo 1 Day)' : 'Locked'}
              </span>
            ) : hasSavedDraftForSelectedDay ? (
              <span className="badge badge-primary">
                Draft Saved · Synced Across Devices
              </span>
            ) : null}
          </div>

          {scheduledPeriods.length === 0 ? (
            <div className="alert alert-info">
              <span>No classes scheduled for this weekday (Sunday / Holiday).</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!isFutureDate && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--surface-muted)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                      {dayCounts.present} Present · {dayCounts.absent} Absent · {dayCounts.pending} Pending
                    </div>
                    {submissionState.isSubmitted && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {submissionState.canUndo
                          ? 'Click Undo Submit below to re-enable quick selection'
                          : 'Locked after 1-day undo window'}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn btn-sm btn-present ${allPresentSelectedDay ? 'active' : ''}`}
                      disabled={isPeriodEditingLocked || allPresentSelectedDay}
                      onClick={() => onMarkAllPeriods(scheduledPeriods, selectedDateISO, 'present')}
                    >
                      <CheckCircle2 size={14} /> All Present
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm btn-absent ${allAbsentSelectedDay ? 'active' : ''}`}
                      disabled={isPeriodEditingLocked || allAbsentSelectedDay}
                      onClick={() => onMarkAllPeriods(scheduledPeriods, selectedDateISO, 'absent')}
                    >
                      <XCircle size={14} /> All Absent
                    </button>
                  </div>
                </div>
              )}

              {morningPeriods.map(renderPeriodRow)}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: 'var(--surface-muted)',
                  color: 'var(--text-secondary)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <Coffee size={15} /> {LUNCH_BREAK.label} ({LUNCH_BREAK.startTime} – {LUNCH_BREAK.endTime}) · Not an attendance period
              </div>
              {afternoonPeriods.map(renderPeriodRow)}

              {!isFutureDate && (
                <div
                  style={{
                    marginTop: 6,
                    paddingTop: 12,
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  {!submissionState.isSubmitted ? (
                    <>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {hasSavedDraftForSelectedDay
                          ? 'Draft auto-saved to your account (synced across all devices). '
                          : ''}
                        {allMarkedForSelectedDay
                          ? 'All classes marked — ready to submit.'
                          : 'Mark Present or Absent for every class to enable Submit.'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!allMarkedForSelectedDay}
                        onClick={() => {
                          const records = scheduledPeriods.map((p) => {
                            const eff = getEffectivePeriodStatus(
                              store.attendance,
                              selectedDateISO,
                              p,
                              now
                            );
                            return {
                              periodId: p.id,
                              status: (eff.status === 'present' ? 'present' : 'absent') as
                                | 'present'
                                | 'absent',
                              subjectCode: p.subjectCode,
                              abbr: p.abbr,
                              subjectName: p.subjectName,
                            };
                          });
                          onSubmitDay(selectedDateISO, records);
                        }}
                      >
                        <Send size={14} /> Submit Day Attendance
                      </button>
                    </>
                  ) : submissionState.canUndo ? (
                    <>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Submitted &amp; added to real attendance. Undo available for {undoHoursLeft}h{' '}
                        {undoMinsLeft}m (up to 1 day).
                      </span>
                      <button
                        type="button"
                        className="btn btn-absent"
                        onClick={() => onUndoSubmitDay(selectedDateISO)}
                      >
                        <RotateCcw size={14} /> Undo Submit
                      </button>
                    </>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--rose)', fontWeight: 600 }}>
                      1-day undo window ended. This submitted day&apos;s attendance is permanently locked.
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Projection · Today + Safe periods to miss */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <TrendingUp size={18} color="var(--primary)" /> Projection · Today
            </h3>
            <span className="badge badge-neutral mono">{todayISO}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {projections.map((proj) => (
              <div
                key={proj.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{proj.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{proj.description}</div>
                </div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 800, whiteSpace: 'nowrap' }}>
                  {proj.projectedPercentage === null ? '—' : `${proj.projectedPercentage.toFixed(1)}%`}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Safe periods to miss (by Subject)</h3>
            <span className="badge badge-neutral mono">Target {store.profile.targetPercentage}%</span>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-secondary)' }}>
            Calculated from your recorded attendance and scheduled future periods through{' '}
            <span className="mono">{store.profile.lastWorkingDay}</span>. Projections depend on the
            timetable and configured target and are not guarantees of institutional policy.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {safeBunks.map((sb) => {
              const curPct =
                sb.recordedTotal > 0
                  ? ((sb.recordedPresent / sb.recordedTotal) * 100).toFixed(1)
                  : '—';
              return (
                <div
                  key={sb.subjectCode}
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'var(--surface-muted)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {sb.abbr} — {sb.subjectName}{' '}
                      <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        ({curPct === '—' ? '—' : `${curPct}%`})
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{sb.note}</div>
                  </div>
                  <span
                    className={`badge ${
                      sb.safeToMiss === null
                        ? 'badge-neutral'
                        : sb.neededToRecover > 0
                        ? 'badge-absent'
                        : sb.safeToMiss === 0
                        ? 'badge-pending'
                        : 'badge-present'
                    } mono`}
                    style={{ fontWeight: 800, whiteSpace: 'nowrap' }}
                  >
                    {sb.safeToMiss === null
                      ? '—'
                      : sb.neededToRecover > 0
                      ? `Short by ${sb.neededToRecover}`
                      : `${sb.safeToMiss} safe`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Hidden usage check */}
      <span style={{ display: 'none' }}>{attendanceKey(selectedDateISO, 'check')}</span>
    </div>
  );
};
