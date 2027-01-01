import React, { useState } from 'react';
import {
  Building2,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LogOut,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  User,
} from 'lucide-react';
import { SectionId, SectionTimetable, StudentStore } from '../types';
import { deriveLastWorkingDayFromEffective } from '../utils/attendance';

interface ProfilePageProps {
  store: StudentStore;
  timetable: SectionTimetable;
  onUpdateProfile: (patch: Partial<StudentStore['profile']>) => Promise<void> | void;
  onSignOut: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  store,
  timetable,
  onUpdateProfile,
  onSignOut,
}) => {
  const { profile } = store;
  const [name, setName] = useState(profile.name);
  const [targetPercentage, setTargetPercentage] = useState(String(profile.targetPercentage));
  const [lastWorkingDay, setLastWorkingDay] = useState(profile.lastWorkingDay);
  const [section, setSection] = useState<SectionId>(profile.section);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [showSystemDetails, setShowSystemDetails] = useState(false);

  const initials = profile.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'MB';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTarget = Math.min(100, Math.max(1, Number(targetPercentage) || 85));
    await onUpdateProfile({
      name: name.trim() || profile.name,
      targetPercentage: parsedTarget,
      lastWorkingDay: lastWorkingDay || deriveLastWorkingDayFromEffective(timetable.effectiveFrom),
      section,
    });
    setSavedMsg('Profile settings saved.');
    setTimeout(() => setSavedMsg(null), 3000);
  };

  return (
    <div className="container">
      {/* Modern Hero Identity Card */}
      <div className="card hero-glass">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
            <div
              className="brand-logo"
              style={{
                width: 58,
                height: 58,
                borderRadius: 18,
                fontSize: 20,
                flexShrink: 0,
              }}
            >
              {initials}
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, lineHeight: 1.2 }}>
                {profile.name}
              </h2>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                  marginTop: 4,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                }}
              >
                <span className="badge badge-primary mono">{profile.rollNumber}</span>
                <span className="badge badge-neutral">AI&amp;DS · Sec {profile.section}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  marginTop: 6,
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  wordBreak: 'break-all',
                }}
              >
                <Mail size={12} style={{ flexShrink: 0 }} />
                <span>{profile.email}</span>
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-absent btn-sm" onClick={onSignOut}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>

        {/* Clean 3-pill summary bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 8,
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)' }}>TARGET</div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 800, color: 'var(--primary)' }}>
              {profile.targetPercentage}%
            </div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)' }}>DETENTION</div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 800, color: 'var(--rose)' }}>
              &lt;75%
            </div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)' }}>ROOM</div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 800 }}>
              {timetable.roomNo}
            </div>
          </div>
        </div>
      </div>

      {/* Main Settings + Timetable Info */}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Sliders size={18} /> Preferences &amp; Section
            </h3>
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label htmlFor="profile-name">Display Name</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="profile-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                />
              </div>
            </div>

            <div className="field">
              <label>Section Timetable</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {(['B', 'C'] as SectionId[]).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`btn ${section === sec ? 'btn-primary' : ''}`}
                    onClick={() => setSection(sec)}
                  >
                    Section {sec}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Changes your active timetable only; your records stay private.
              </span>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="target-pct">Target Attendance (%)</label>
                <input
                  id="target-pct"
                  type="number"
                  min={1}
                  max={100}
                  className="input mono"
                  value={targetPercentage}
                  onChange={(e) => setTargetPercentage(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="last-day">Semester End Date</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="last-day"
                    type="date"
                    className="input mono"
                    value={lastWorkingDay}
                    onChange={(e) => setLastWorkingDay(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Auto-calculate from timetable W.e.f date"
                    onClick={() =>
                      setLastWorkingDay(deriveLastWorkingDayFromEffective(timetable.effectiveFrom))
                    }
                    style={{ flexShrink: 0, minHeight: 44 }}
                  >
                    <RotateCcw size={14} />
                  </button>
                </div>
              </div>
            </div>

            {savedMsg && (
              <div className="alert alert-success">
                <CheckCircle2 size={16} />
                <span>{savedMsg}</span>
              </div>
            )}

            <button type="submit" className="btn btn-primary">
              <Save size={15} /> Save Preferences
            </button>
          </form>
        </div>

        {/* Clean Key-Value Settings Card */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Building2 size={18} /> Academic &amp; Timetable Details
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              {
                icon: <User size={14} />,
                label: 'Branch',
                value: timetable.branchLabel,
              },
              {
                icon: <CalendarRange size={14} />,
                label: 'Academic Year',
                value: timetable.academicYear,
                mono: true,
              },
              {
                icon: <CalendarRange size={14} />,
                label: 'Batch & Reg',
                value: `${timetable.batch} · ${timetable.regulation}`,
                mono: true,
              },
              {
                icon: <CalendarRange size={14} />,
                label: 'Effective From',
                value: timetable.effectiveFrom,
                mono: true,
              },
              {
                icon: <ShieldCheck size={14} />,
                label: 'Session & Sync',
                value: 'Persistent Login · Live Sync',
              },
            ].map((row) => (
              <div
                key={row.label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--surface-muted)',
                  border: '1px solid var(--border)',
                  fontSize: 12.5,
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    color: 'var(--text-muted)',
                    fontWeight: 600,
                  }}
                >
                  {row.icon}
                  {row.label}
                </span>
                <span
                  className={row.mono ? 'mono' : ''}
                  style={{ fontWeight: 700, textAlign: 'right' }}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ width: '100%', justifyContent: 'space-between' }}
              onClick={() => setShowSystemDetails((v) => !v)}
            >
              <span>Integration &amp; Policy Notes</span>
              {showSystemDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {showSystemDetails && (
              <div className="alert alert-info" style={{ marginTop: 8, fontSize: 12 }}>
                <div>
                  <strong>Active Stack:</strong> Node.js + SQLite with real-time SSE sync and
                  session authentication.
                  <div style={{ marginTop: 4 }}>
                    <strong>Not connected:</strong> College ERP attendance sync and SMTP email
                    verification delivery.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
