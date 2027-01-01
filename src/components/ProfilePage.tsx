import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  LogOut,
  Save,
  Shield,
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTarget = Math.min(100, Math.max(1, Number(targetPercentage) || 85));
    await onUpdateProfile({
      name: name.trim() || profile.name,
      targetPercentage: parsedTarget,
      lastWorkingDay: lastWorkingDay || deriveLastWorkingDayFromEffective(timetable.effectiveFrom),
      section,
    });
    setSavedMsg('Profile & attendance settings saved to database.');
    setTimeout(() => setSavedMsg(null), 3000);
  };

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Student Profile &amp; Settings</h2>
        <button type="button" className="btn btn-absent" onClick={onSignOut}>
          <LogOut size={15} /> Sign Out
        </button>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <User size={18} color="var(--primary)" /> Account Details
            </h3>
            <span className="badge badge-primary mono">{profile.rollNumber}</span>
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
              <label>Registered Email (Locked to Roll Number)</label>
              <input className="input mono" value={profile.email} disabled />
            </div>

            <div className="field">
              <label>Active Section Timetable</label>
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
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Switching sections loads that section&apos;s timetable for your account only; it never
                exposes or modifies another student&apos;s records.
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="last-day">Last Working Day</label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => setLastWorkingDay(deriveLastWorkingDayFromEffective(timetable.effectiveFrom))}
                  >
                    Auto from Timetable
                  </button>
                </div>
                <input
                  id="last-day"
                  type="date"
                  className="input mono"
                  value={lastWorkingDay}
                  onChange={(e) => setLastWorkingDay(e.target.value)}
                />
              </div>
            </div>

            {savedMsg && (
              <div className="alert alert-success">
                <CheckCircle2 size={16} />
                <span>{savedMsg}</span>
              </div>
            )}

            <button type="submit" className="btn btn-primary">
              <Save size={15} /> Save Profile &amp; Settings
            </button>
          </form>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Sliders size={18} color="var(--primary)" /> Active Timetable Metadata
              </h3>
            </div>
            <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div>
                <strong>Branch:</strong> {timetable.branchLabel}
              </div>
              <div>
                <strong>Room:</strong> <span className="mono">{timetable.roomNo}</span> ·{' '}
                <strong>A.Y.:</strong> <span className="mono">{timetable.academicYear}</span>
              </div>
              <div>
                <strong>Regulation:</strong> <span className="mono">{timetable.regulation}</span> ·{' '}
                <strong>W.e.f:</strong> <span className="mono">{timetable.effectiveFrom}</span>
              </div>
              <div>
                <strong>Status:</strong>{' '}
                {timetable.isCustomEdited ? 'Custom Edited Timetable' : 'Official Transcribed Timetable'}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Database size={18} color="var(--primary)" /> Account Data Management
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
              All attendance, submissions, points, and feedback are permanently persisted in the
              SQLite database for <span className="mono">{profile.rollNumber}</span>.
            </p>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Shield size={18} color="var(--emerald)" /> Backend &amp; Policy Status
              </h3>
            </div>
            <div className="alert alert-info">
              <div style={{ fontSize: 12 }}>
                <strong>Connected:</strong> Node.js API + SQLite database with{' '}
                <code>scrypt</code> password hashing and session-token authentication.
                <div style={{ marginTop: 6 }}>
                  <strong>Optional institutional integrations not yet configured:</strong> SMTP
                  email verification delivery, college ERP attendance sync, and official
                  detention/condonation policy rules.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
