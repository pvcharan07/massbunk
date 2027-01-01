import React, { useState } from 'react';
import {
  Award,
  Building2,
  CalendarRange,
  CheckCircle2,
  Edit3,
  GraduationCap,
  Hash,
  LogOut,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  X,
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
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const [targetPercentage, setTargetPercentage] = useState(String(profile.targetPercentage));
  const [lastWorkingDay, setLastWorkingDay] = useState(profile.lastWorkingDay);
  const [section, setSection] = useState<SectionId>(profile.section);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const initials =
    profile.name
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
    setIsEditing(false);
    setSavedMsg('Profile settings saved.');
    setTimeout(() => setSavedMsg(null), 3000);
  };

  return (
    <div className="container" style={{ maxWidth: 680 }}>
      {/* Centered Rounded Avatar + Name Below + Full Details Below */}
      <div className="card hero-glass" style={{ textAlign: 'center', padding: '24px 18px' }}>
        <div
          className="brand-logo"
          style={{
            width: 84,
            height: 84,
            borderRadius: '50%',
            margin: '0 auto 12px',
            fontSize: 28,
            border: '3px solid rgba(255, 255, 255, 0.45)',
          }}
        >
          {initials}
        </div>

        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>{profile.name}</h2>

        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginTop: 8,
          }}
        >
          <span className="badge badge-primary mono">{profile.rollNumber}</span>
          <span className="badge badge-neutral">AI&amp;DS · Section {profile.section}</span>
          <span className="badge badge-neutral">III B.Tech II-Sem</span>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: 10,
            marginTop: 16,
            flexWrap: 'wrap',
          }}
        >
          {!isEditing && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setName(profile.name);
                setTargetPercentage(String(profile.targetPercentage));
                setLastWorkingDay(profile.lastWorkingDay);
                setSection(profile.section);
                setIsEditing(true);
              }}
            >
              <Edit3 size={14} /> Edit Profile
            </button>
          )}
          <button type="button" className="btn btn-sm btn-absent" onClick={onSignOut}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="alert alert-success">
          <CheckCircle2 size={16} />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Full Student Details Below (Read-only unless Edit Profile clicked) */}
      {!isEditing ? (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <GraduationCap size={18} /> Full Student Details
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { icon: <Hash size={14} />, label: 'Roll Number', value: profile.rollNumber, mono: true },
              { icon: <Mail size={14} />, label: 'Personal Email', value: profile.email, mono: true },
              {
                icon: <GraduationCap size={14} />,
                label: 'Year & Semester',
                value: 'III Year B.Tech · II-Semester',
              },
              {
                icon: <CalendarRange size={14} />,
                label: 'Academic Year',
                value: `${timetable.academicYear} (Batch ${timetable.batch})`,
                mono: true,
              },
              {
                icon: <Building2 size={14} />,
                label: 'Branch & Section',
                value: `AI & Data Science · Section ${profile.section} (Room ${timetable.roomNo})`,
              },
              {
                icon: <Award size={14} />,
                label: 'Attendance Policy',
                value: `Target ${profile.targetPercentage}% · Detention <75%`,
                mono: true,
              },
              {
                icon: <CalendarRange size={14} />,
                label: 'Semester Dates',
                value: `${timetable.effectiveFrom} → ${profile.lastWorkingDay}`,
                mono: true,
              },
              {
                icon: <ShieldCheck size={14} />,
                label: 'Regulation & Sync',
                value: `${timetable.regulation} · Real-Time Persistent Login`,
              },
            ].map((row) => (
              <div
                key={row.label}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  padding: '11px 12px',
                  borderRadius: 12,
                  background: 'var(--surface-muted)',
                  border: '1px solid var(--border)',
                  fontSize: 13,
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    color: 'var(--text-muted)',
                    fontWeight: 600,
                  }}
                >
                  {row.icon}
                  {row.label}
                </span>
                <span className={row.mono ? 'mono' : ''} style={{ fontWeight: 700, textAlign: 'right' }}>
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Edit3 size={18} /> Edit Profile &amp; Preferences
            </h3>
            <button type="button" className="btn btn-sm" onClick={() => setIsEditing(false)}>
              <X size={14} /> Cancel
            </button>
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field">
              <label htmlFor="profile-name">Student Name</label>
              <input
                id="profile-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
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
                    AI&amp;DS Section {sec}
                  </button>
                ))}
              </div>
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
                    title="Auto from timetable"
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

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setIsEditing(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                <Save size={15} /> Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
