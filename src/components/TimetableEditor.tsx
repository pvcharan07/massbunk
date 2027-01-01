import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PERIOD_SLOTS, SUBJECT_CATALOG } from '../data/timetables';
import { SectionId, SectionTimetable, TimetablePeriod, Weekday } from '../types';
import { apiResetSectionTimetable, apiSaveSectionTimetable } from '../utils/api';

interface TimetableEditorProps {
  timetable: SectionTimetable;
  lastWorkingDay: string;
  onUpdate: (updated: SectionTimetable) => void;
  onClose: () => void;
}

const EDIT_DAYS: Array<Exclude<Weekday, 'SUN'>> = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const TimetableEditor: React.FC<TimetableEditorProps> = ({
  timetable,
  lastWorkingDay,
  onUpdate,
  onClose,
}) => {
  const [draft, setDraft] = useState<SectionTimetable>(() =>
    JSON.parse(JSON.stringify(timetable)) as SectionTimetable
  );
  const [selectedDay, setSelectedDay] = useState<Exclude<Weekday, 'SUN'>>('MON');
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const dayPeriods = draft.days[selectedDay] ?? [];

  const updatePeriod = (idx: number, patch: Partial<TimetablePeriod>) => {
    setDraft((prev) => {
      const nextDays = { ...prev.days };
      const list = [...(nextDays[selectedDay] ?? [])];
      const updated = { ...list[idx], ...patch };
      if (patch.abbr && SUBJECT_CATALOG[patch.abbr]) {
        updated.subjectName = SUBJECT_CATALOG[patch.abbr].name;
        updated.subjectCode = SUBJECT_CATALOG[patch.abbr].code;
        updated.isLabBlock = Boolean(SUBJECT_CATALOG[patch.abbr].isLab);
      }
      list[idx] = updated;
      nextDays[selectedDay] = list;
      return { ...prev, days: nextDays, isCustomEdited: true };
    });
  };

  const addPeriod = () => {
    const nextNum = dayPeriods.length + 1;
    const slot = PERIOD_SLOTS[Math.min(nextNum - 1, PERIOD_SLOTS.length - 1)];
    const newPeriod: TimetablePeriod = {
      id: `${selectedDay}-P${Date.now().toString(36)}`,
      periodNumber: nextNum,
      startTime: slot.startTime,
      endTime: slot.endTime,
      abbr: 'BDA',
      subjectName: SUBJECT_CATALOG.BDA.name,
      subjectCode: SUBJECT_CATALOG.BDA.code,
    };
    setDraft((prev) => ({
      ...prev,
      isCustomEdited: true,
      days: {
        ...prev.days,
        [selectedDay]: [...(prev.days[selectedDay] ?? []), newPeriod],
      },
    }));
  };

  const removePeriod = (idx: number) => {
    setDraft((prev) => {
      const list = [...(prev.days[selectedDay] ?? [])];
      list.splice(idx, 1);
      return {
        ...prev,
        isCustomEdited: true,
        days: { ...prev.days, [selectedDay]: list },
      };
    });
  };

  const handleSave = async () => {
    const saved = await apiSaveSectionTimetable(draft);
    onUpdate(saved);
    setMessage(`Saved Section ${draft.section} timetable to database. All schedules and projections updated.`);
  };

  const handleReset = async (sec: SectionId) => {
    const official = await apiResetSectionTimetable(sec);
    setDraft(official);
    onUpdate(official);
    setMessage(`Reset Section ${sec} to the official AITS timetable.`);
  };

  const handleImportJson = async () => {
    try {
      const parsed = JSON.parse(importText) as SectionTimetable;
      if (!parsed.days || !parsed.section) {
        setMessage('Invalid timetable JSON: missing section or days.');
        return;
      }
      const next = { ...parsed, section: draft.section, isCustomEdited: true };
      const saved = await apiSaveSectionTimetable(next);
      setDraft(saved);
      onUpdate(saved);
      setShowImport(false);
      setImportText('');
      setMessage('Imported timetable JSON successfully.');
    } catch {
      setMessage('Could not parse JSON. Please check formatting.');
    }
  };

  const hasYearConflict =
    (draft.section === 'B' && draft.academicYear === '2025-2026') ||
    lastWorkingDay < '2026-11-30';

  return (
    <div className="card" style={{ borderColor: 'var(--primary)' }}>
      <div className="card-header">
        <h3 className="card-title">
          Timetable Editor · Section {draft.section} ({draft.branchLabel})
        </h3>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          <X size={14} /> Close
        </button>
      </div>

      <div className="alert alert-warn" style={{ marginBottom: 14 }}>
        <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Source Metadata &amp; Manual Review Notice:</strong> Room{' '}
          <span className="mono">{draft.roomNo}</span> · Reg{' '}
          <span className="mono">{draft.regulation}</span> · Batch{' '}
          <span className="mono">{draft.batch}</span> · W.e.f{' '}
          <span className="mono">{draft.effectiveFrom}</span> · Printed A.Y.:{' '}
          <span className="mono">{draft.academicYear}</span>.
          {hasYearConflict && (
            <div style={{ marginTop: 4 }}>
              Note: Section B sheet prints A.Y. 2025–2026 while Section C prints A.Y. 2026–2027,
              both effective 30-11-2026, while the default Last Working Day is{' '}
              <span className="mono">{lastWorkingDay}</span>. Please review and adjust dates or
              cells below if needed.
            </div>
          )}
        </div>
      </div>

      {message && (
        <div className="alert alert-success" style={{ marginBottom: 12 }}>
          <Check size={16} />
          <span>{message}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {EDIT_DAYS.map((d) => (
          <button
            key={d}
            type="button"
            className={`btn btn-sm ${selectedDay === d ? 'btn-primary' : ''}`}
            onClick={() => setSelectedDay(d)}
          >
            <CalendarDays size={12} /> {d} ({(draft.days[d] ?? []).length})
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
        {dayPeriods.map((p, idx) => (
          <div
            key={p.id}
            className="editor-row"
            style={{
              background: p.needsReview ? 'var(--amber-soft)' : 'var(--surface-muted)',
            }}
          >
            <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
              P{p.periodNumber}
            </span>
            <select
              className="select"
              value={p.abbr}
              onChange={(e) => updatePeriod(idx, { abbr: e.target.value })}
            >
              {Object.keys(SUBJECT_CATALOG).map((abbr) => (
                <option key={abbr} value={abbr}>
                  {abbr} — {SUBJECT_CATALOG[abbr].name}
                </option>
              ))}
              {!SUBJECT_CATALOG[p.abbr] && <option value={p.abbr}>{p.abbr}</option>}
            </select>
            <input
              className="input"
              value={p.subjectName}
              onChange={(e) => updatePeriod(idx, { subjectName: e.target.value })}
              placeholder="Subject name"
            />
            <input
              className="input mono"
              value={p.startTime}
              onChange={(e) => updatePeriod(idx, { startTime: e.target.value })}
              placeholder="09:10 AM"
            />
            <input
              className="input mono"
              value={p.endTime}
              onChange={(e) => updatePeriod(idx, { endTime: e.target.value })}
              placeholder="10:00 AM"
            />
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className={`btn btn-sm ${p.needsReview ? 'btn-primary' : ''}`}
                title="Flag cell for manual review"
                onClick={() => updatePeriod(idx, { needsReview: !p.needsReview })}
              >
                <AlertTriangle size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm btn-absent"
                title="Remove period"
                onClick={() => removePeriod(idx)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={addPeriod}>
            <Plus size={14} /> Add Period
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setShowImport((v) => !v)}>
            <Upload size={14} /> Import JSON
          </button>
          <button type="button" className="btn btn-sm" onClick={() => handleReset(draft.section)}>
            <RotateCcw size={14} /> Reset to Official
          </button>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleSave}>
          <Check size={14} /> Save Timetable Changes
        </button>
      </div>

      {showImport && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <textarea
            className="textarea mono"
            rows={5}
            placeholder="Paste SectionTimetable JSON here..."
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={handleImportJson}>
            <Check size={14} /> Apply Imported JSON
          </button>
        </div>
      )}
    </div>
  );
};
