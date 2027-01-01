import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  MessageSquare,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AdminOverview,
  AdminRosterEntry,
  apiAdminDeleteStudent,
  apiAdminLogout,
  apiAdminOverview,
  apiAdminResetStudentPassword,
} from '../utils/api';

interface AdminPanelProps {
  adminEmail: string;
  onSignOut: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ adminEmail, onSignOut }) => {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'registered' | 'unregistered' | 'B' | 'C'>('all');
  const [search, setSearch] = useState('');
  const [resetRoll, setResetRoll] = useState<string | null>(null);
  const [newPwd, setNewPwd] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiAdminOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const filteredRoster = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.roster.filter((item) => {
      if (filter === 'registered' && !item.registered) return false;
      if (filter === 'unregistered' && item.registered) return false;
      if ((filter === 'B' || filter === 'C') && item.section !== filter) return false;
      if (!q) return true;
      return (
        item.rollNumber.toLowerCase().includes(q) ||
        (item.name ?? '').toLowerCase().includes(q) ||
        (item.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [data, filter, search]);

  const handleResetPassword = async (e: React.FormEvent, roll: string) => {
    e.preventDefault();
    if (newPwd.length < 4) return;
    try {
      await apiAdminResetStudentPassword(roll, newPwd);
      setMsg(`Password updated for ${roll}`);
      setResetRoll(null);
      setNewPwd('');
      await loadOverview();
      setTimeout(() => setMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password');
    }
  };

  const handleDeleteStudent = async (roll: string) => {
    try {
      await apiAdminDeleteStudent(roll);
      setMsg(`Removed account ${roll}`);
      await loadOverview();
      setTimeout(() => setMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete student account');
    }
  };

  const handleLogout = async () => {
    await apiAdminLogout();
    onSignOut();
  };

  return (
    <div className="app-shell" style={{ paddingBottom: 32 }}>
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand-group">
            <div className="brand-logo">MB</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, lineHeight: 1.1 }}>MassBunk Admin</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{adminEmail}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={loadOverview}>
              <RefreshCw size={13} /> Refresh
            </button>
            <button type="button" className="btn btn-sm btn-absent" onClick={handleLogout}>
              <LogOut size={13} /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <div className="container">
        {msg && (
          <div className="alert alert-success">
            <CheckCircle2 size={16} />
            <span>{msg}</span>
          </div>
        )}
        {error && (
          <div className="alert alert-error">
            <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="card">Loading student roster...</div>
        ) : data ? (
          <>
            {/* Summary KPIs */}
            <div className="grid-4">
              <div className="card">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                  TOTAL ALLOWED ROLLS
                </div>
                <div className="mono" style={{ fontSize: 28, fontWeight: 800, marginTop: 4 }}>
                  {data.totalAllowed}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                  REGISTERED
                </div>
                <div
                  className="mono"
                  style={{ fontSize: 28, fontWeight: 800, marginTop: 4, color: 'var(--emerald)' }}
                >
                  {data.registeredCount}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                  NOT REGISTERED
                </div>
                <div
                  className="mono"
                  style={{ fontSize: 28, fontWeight: 800, marginTop: 4, color: 'var(--amber)' }}
                >
                  {data.unregisteredCount}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                  FEEDBACKS
                </div>
                <div className="mono" style={{ fontSize: 28, fontWeight: 800, marginTop: 4 }}>
                  {data.feedbacks.length}
                </div>
              </div>
            </div>

            {/* Roster Explorer */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Users size={18} /> Student Registration &amp; Account Details
                </h3>
                <span className="badge badge-neutral mono">
                  Showing {filteredRoster.length} / {data.totalAllowed}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <div style={{ position: 'relative', flex: '1 1 220px' }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 34 }}
                    placeholder="Search roll number, name, or email..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['all', 'All'],
                      ['registered', 'Registered'],
                      ['unregistered', 'Not Registered'],
                      ['B', 'Sec B'],
                      ['C', 'Sec C'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`btn btn-sm ${filter === val ? 'btn-primary' : ''}`}
                      onClick={() => setFilter(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
                {filteredRoster.map((st: AdminRosterEntry) => (
                  <div
                    key={st.rollNumber}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      padding: 12,
                      background: 'var(--surface-muted)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontWeight: 800, fontSize: 14 }}>
                          {st.rollNumber}
                        </span>
                        {st.registered ? (
                          <span className="badge badge-present">
                            <CheckCircle2 size={12} /> Registered
                          </span>
                        ) : (
                          <span className="badge badge-neutral">
                            <XCircle size={12} /> Not Registered
                          </span>
                        )}
                        {st.section && (
                          <span className="badge badge-primary">Sec {st.section}</span>
                        )}
                      </div>

                      {st.registered && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setResetRoll(resetRoll === st.rollNumber ? null : st.rollNumber);
                              setNewPwd('');
                            }}
                          >
                            <KeyRound size={13} /> Reset Password
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-absent"
                            onClick={() => handleDeleteStudent(st.rollNumber)}
                          >
                            <Trash2 size={13} /> Remove
                          </button>
                        </div>
                      )}
                    </div>

                    {st.registered ? (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                          gap: 6,
                          fontSize: 12,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <div>
                          <strong>Name:</strong> {st.name}
                        </div>
                        <div>
                          <strong>Email:</strong> <span className="mono">{st.email}</span>
                        </div>
                        <div>
                          <strong>Password:</strong>{' '}
                          <span className="mono">{st.passwordStatus}</span>
                        </div>
                        <div>
                          <strong>Attendance:</strong>{' '}
                          <span className="mono">
                            {st.presentPeriods} Present / {st.recordedPeriods} Recorded (
                            {st.submittedDays} submitted days)
                          </span>
                        </div>
                        <div>
                          <strong>Target / End:</strong>{' '}
                          <span className="mono">
                            {st.targetPercentage}% · {st.lastWorkingDay}
                          </span>
                        </div>
                        <div>
                          <strong>Joined:</strong>{' '}
                          <span className="mono">
                            {st.createdAt ? new Date(st.createdAt).toLocaleString() : '—'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Student has not created an account yet.
                      </div>
                    )}

                    {resetRoll === st.rollNumber && (
                      <form
                        onSubmit={(e) => handleResetPassword(e, st.rollNumber)}
                        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}
                      >
                        <input
                          type="text"
                          className="input"
                          style={{ flex: '1 1 180px' }}
                          placeholder="Enter new password (min 4 chars)"
                          value={newPwd}
                          onChange={(e) => setNewPwd(e.target.value)}
                          required
                        />
                        <button type="submit" className="btn btn-sm btn-primary">
                          Save New Password
                        </button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Student Feedbacks */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <MessageSquare size={18} /> Student Feedback Messages
                </h3>
                <span className="badge badge-neutral mono">{data.feedbacks.length}</span>
              </div>
              {data.feedbacks.length === 0 ? (
                <div className="alert alert-info">No feedback messages submitted yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {data.feedbacks.map((fb) => (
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <strong className="mono">{fb.rollNumber}</strong>
                        <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {new Date(fb.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <div>{fb.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : null}

        <div className="alert alert-info" style={{ fontSize: 12 }}>
          <Shield size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            Passwords are stored securely using salted <code>scrypt</code> hashes (plaintext
            passwords are never stored). Use <strong>Reset Password</strong> above if any student
            needs a new password.
          </span>
        </div>
      </div>
    </div>
  );
};
