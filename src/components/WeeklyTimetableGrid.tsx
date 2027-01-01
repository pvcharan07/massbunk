import React from 'react';
import { CalendarDays } from 'lucide-react';
import { LUNCH_BREAK, PERIOD_SLOTS } from '../data/timetables';
import { SectionTimetable, Weekday } from '../types';
import { getPeriodLiveState, getWeekdayForDateISO } from '../utils/attendance';

interface WeeklyTimetableGridProps {
  timetable: SectionTimetable;
  todayISO: string;
  now: Date;
}

const DAYS: Array<Exclude<Weekday, 'SUN'>> = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const WeeklyTimetableGrid: React.FC<WeeklyTimetableGridProps> = React.memo(({
  timetable,
  todayISO,
  now,
}) => {
  const todayWeekday = getWeekdayForDateISO(todayISO);

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <CalendarDays size={18} color="var(--primary)" /> Weekly Working Timetable · Section{' '}
          {timetable.section}
        </h3>
        <span className="badge badge-neutral mono">
          Room {timetable.roomNo} · W.e.f {timetable.effectiveFrom}
        </span>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 12,
            minWidth: 780,
          }}
        >
          <thead>
            <tr style={{ background: 'var(--surface-muted)' }}>
              <th
                style={{
                  padding: '8px 10px',
                  textAlign: 'left',
                  border: '1px solid var(--border)',
                  fontWeight: 700,
                }}
              >
                Day
              </th>
              {PERIOD_SLOTS.slice(0, 4).map((slot) => (
                <th
                  key={slot.periodNumber}
                  style={{
                    padding: '8px 8px',
                    textAlign: 'center',
                    border: '1px solid var(--border)',
                    fontWeight: 700,
                  }}
                >
                  <div>P{slot.periodNumber}</div>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {slot.startTime}–{slot.endTime}
                  </div>
                </th>
              ))}
              <th
                style={{
                  padding: '8px 6px',
                  textAlign: 'center',
                  border: '1px solid var(--border)',
                  background: 'var(--amber-soft)',
                  color: 'var(--amber)',
                  fontWeight: 700,
                }}
              >
                <div>Lunch</div>
                <div className="mono" style={{ fontSize: 10 }}>
                  {LUNCH_BREAK.startTime}–{LUNCH_BREAK.endTime}
                </div>
              </th>
              {PERIOD_SLOTS.slice(4).map((slot) => (
                <th
                  key={slot.periodNumber}
                  style={{
                    padding: '8px 8px',
                    textAlign: 'center',
                    border: '1px solid var(--border)',
                    fontWeight: 700,
                  }}
                >
                  <div>P{slot.periodNumber}</div>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    {slot.startTime}–{slot.endTime}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAYS.map((day) => {
              const isToday = day === todayWeekday;
              const periods = timetable.days[day] ?? [];
              const byNum = new Map(periods.map((p) => [p.periodNumber, p]));

              const renderCell = (periodNum: number) => {
                const p = byNum.get(periodNum);
                if (!p) {
                  return (
                    <td
                      key={periodNum}
                      style={{
                        padding: '8px',
                        textAlign: 'center',
                        border: '1px solid var(--border)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      —
                    </td>
                  );
                }
                const live =
                  isToday && getPeriodLiveState(todayISO, p.startTime, p.endTime, now) === 'live';
                return (
                  <td
                    key={periodNum}
                    title={`${p.subjectName} (${p.subjectCode})`}
                    style={{
                      padding: '8px 6px',
                      textAlign: 'center',
                      border: live ? '2px solid var(--primary)' : '1px solid var(--border)',
                      background: live
                        ? 'var(--primary-soft)'
                        : p.isLabBlock
                        ? 'rgba(255, 255, 255, 0.04)'
                        : 'transparent',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 12 }}>{p.abbr}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-secondary)', lineHeight: 1.2 }}>
                      {p.subjectName}
                    </div>
                  </td>
                );
              };

              return (
                <tr
                  key={day}
                  style={{
                    background: isToday ? 'rgba(79, 70, 229, 0.04)' : 'transparent',
                  }}
                >
                  <td
                    style={{
                      padding: '8px 10px',
                      border: '1px solid var(--border)',
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {day}{' '}
                    {isToday && (
                      <span className="badge badge-primary" style={{ marginLeft: 4, fontSize: 10 }}>
                        Today
                      </span>
                    )}
                  </td>
                  {[1, 2, 3, 4].map(renderCell)}
                  <td
                    style={{
                      padding: '6px',
                      textAlign: 'center',
                      border: '1px solid var(--border)',
                      background: 'var(--amber-soft)',
                      color: 'var(--amber)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    Break
                  </td>
                  {[5, 6, 7].map(renderCell)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
});
