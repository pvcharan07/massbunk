import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Building2,
  CheckCircle2,
  Download,
  KeyRound,
  LogOut,
  MessageSquare,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Shield,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { getOfficialTimetable } from '../data/timetables';
import { MassBunkLogo } from './MassBunkLogo';
import {
  AdminOverview,
  apiAdminDeleteStudent,
  apiAdminLogout,
  apiAdminOverview,
  apiAdminResetStudentPassword,
  apiAdminSendMessage,
  apiAdminSetMessagingBlocked,
} from '../utils/api';
import {
  calculateCompletedSemesterStats,
  parseEffectiveFromToISO,
  toLocalDateISO,
} from '../utils/attendance';

interface AdminPanelProps {
  adminEmail: string;
  onSignOut: () => void;
}

function csvEscape(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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
  const [directRoll, setDirectRoll] = useState('');
  const [directMsg, setDirectMsg] = useState('');
  const [sendingDirect, setSendingDirect] = useState(false);
  const [replyFeedbackId, setReplyFeedbackId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [blockingRoll, setBlockingRoll] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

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

  const enrichedRoster = useMemo(() => {
    if (!data) return [];
    const ttB = data.timetables?.B ?? getOfficialTimetable('B');
    const ttC = data.timetables?.C ?? getOfficialTimetable('C');
    const now = new Date();

    return data.roster.map((st) => {
      if (!st.registered || !st.section) {
        return {
          ...st,
          attendedPeriods: 0,
          completedPeriods: 0,
          absentPeriods: 0,
          percentage: null as number | null,
          points: 0,
          policyLabel: 'Not Registered',
          policyClass: 'badge-neutral',
        };
      }
      const tt = st.section === 'C' ? ttC : ttB;
      const semStart = parseEffectiveFromToISO(tt.effectiveFrom);
      const target = st.targetPercentage ?? 85;
      const sem = calculateCompletedSemesterStats(tt, st.attendance, semStart, target, now);
      const absentCount = sem.completedPeriods - sem.attendedPeriods;
      const points = sem.attendedPeriods * 2 - absentCount;

      let policyLabel = 'No Classes Yet';
      let policyClass = 'badge-neutral';
      if (sem.completedPeriods > 0) {
        if (sem.status === 'detained_risk') {
          policyLabel = 'Detained (<75%)';
          policyClass = 'badge-absent';
        } else if (sem.status === 'below_target') {
          policyLabel = `Below ${target}%`;
          policyClass = 'badge-pending';
        } else {
          policyLabel = `On Track (≥${target}%)`;
          policyClass = 'badge-present';
        }
      }

      return {
        ...st,
        attendedPeriods: sem.attendedPeriods,
        completedPeriods: sem.completedPeriods,
        absentPeriods: absentCount,
        percentage: sem.completedPeriods > 0 ? sem.percentageOfCompleted : null,
        points,
        policyLabel,
        policyClass,
      };
    });
  }, [data]);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRoster.filter((item) => {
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
  }, [enrichedRoster, filter, search]);

  const handleExportCsv = () => {
    const headers = [
      'Roll Number',
      'Registration Status',
      'Name',
      'Email',
      'Section',
      'Attended Periods',
      'Completed Periods',
      'Absent Periods',
      'Attendance %',
      'Policy Status',
      'Points',
      'Submitted Days',
      'Target %',
      'Joined At',
    ];
    const rows = filteredRoster.map((st) => [
      st.rollNumber,
      st.registered ? 'Registered' : 'Not Registered',
      st.name ?? '-',
      st.email ?? '-',
      st.section ?? '-',
      st.registered ? st.attendedPeriods : '-',
      st.registered ? st.completedPeriods : '-',
      st.registered ? st.absentPeriods : '-',
      st.percentage !== null ? `${st.percentage.toFixed(1)}%` : '-',
      st.policyLabel,
      st.registered ? st.points : '-',
      st.registered ? st.submittedDays : '-',
      st.targetPercentage ?? '-',
      st.createdAt ? new Date(st.createdAt).toLocaleString() : '-',
    ]);

    const csvContent =
      [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `massbunk-attendance-${toLocalDateISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg(`Exported ${filteredRoster.length} student rows to CSV.`);
    setTimeout(() => setMsg(null), 3000);
  };

  const handleExportPrintTable = () => {
    const win = window.open('', '_blank', 'width=1100,height=780');
    if (!win) return;
    const rowsHtml = filteredRoster
      .map(
        (st) => `
        <tr>
          <td>${st.rollNumber}</td>
          <td>${st.registered ? 'Registered' : 'Not Registered'}</td>
          <td>${st.name ?? '—'}</td>
          <td>${st.email ?? '—'}</td>
          <td>${st.section ?? '—'}</td>
          <td>${st.registered ? `${st.attendedPeriods} / ${st.completedPeriods}` : '—'}</td>
          <td>${st.registered ? st.absentPeriods : '—'}</td>
          <td><strong>${st.percentage !== null ? `${st.percentage.toFixed(1)}%` : '—'}</strong></td>
          <td>${st.policyLabel}</td>
          <td>${st.registered ? st.points : '—'}</td>
        </tr>`
      )
      .join('');

    win.document.write(`<!doctype html>
      <html>
        <head>
          <title>MassBunk Attendance Report (${toLocalDateISO()})</title>
          <style>
            body { font-family: Inter, Arial, sans-serif; padding: 24px; color: #111; }
            h1 { margin: 0 0 4px; font-size: 20px; }
            .sub { color: #555; font-size: 12px; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #ccc; padding: 7px 8px; text-align: left; }
            th { background: #f3f4f6; font-weight: 700; }
            tr:nth-child(even) { background: #fafafa; }
            @media print { body { padding: 8px; } }
          </style>
        </head>
        <body>
          <h1>MassBunk — B.Tech AI &amp; DS Attendance Report</h1>
          <div class="sub">
            Created by Venkata Charan (24HM1A30A5) · Generated: ${new Date().toLocaleString()} ·
            Filter: ${filter.toUpperCase()} (${filteredRoster.length} students)
          </div>
          <table>
            <thead>
              <tr>
                <th>Roll Number</th>
                <th>Status</th>
                <th>Name</th>
                <th>Email</th>
                <th>Sec</th>
                <th>Attended / Completed</th>
                <th>Absent</th>
                <th>Attendance %</th>
                <th>Policy Status</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </body>
      </html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  const handleResetPassword = async (e: React.FormEvent, roll: string) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(newPwd)) {
      setError('Student password must be exactly 6 numeric digits (0–9).');
      return;
    }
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

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directRoll || !directMsg.trim()) return;
    setSendingDirect(true);
    setError(null);
    try {
      await apiAdminSendMessage({ rollNumber: directRoll, message: directMsg.trim() });
      setMsg(`Sent message to ${directRoll}`);
      setDirectMsg('');
      await loadOverview();
      setTimeout(() => setMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSendingDirect(false);
    }
  };

  const handleSendFeedbackReply = async (e: React.FormEvent, roll: string, feedbackId: string) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSendingReply(true);
    setError(null);
    try {
      await apiAdminSendMessage({
        rollNumber: roll,
        message: replyText.trim(),
        feedbackId,
      });
      setMsg(`Replied to ${roll}`);
      setReplyFeedbackId(null);
      setReplyText('');
      await loadOverview();
      setTimeout(() => setMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send reply');
    } finally {
      setSendingReply(false);
    }
  };

  const handleToggleMessagingBlock = async (roll: string, nextBlocked: boolean) => {
    setBlockingRoll(roll);
    setError(null);
    try {
      await apiAdminSetMessagingBlocked(roll, nextBlocked);
      setMsg(
        nextBlocked
          ? `Blocked ${roll} from sending unnecessary feedback messages.`
          : `Unblocked ${roll} — messaging enabled again.`
      );
      await loadOverview();
      setTimeout(() => setMsg(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update messaging block status');
    } finally {
      setBlockingRoll(null);
    }
  };

  const rosterByRoll = useMemo(() => {
    const map = new Map<string, AdminOverview['roster'][number]>();
    if (data) {
      for (const r of data.roster) map.set(r.rollNumber, r);
    }
    return map;
  }, [data]);

  const handleLogout = async () => {
    await apiAdminLogout();
    onSignOut();
  };

  return (
    <div className="app-shell" style={{ paddingBottom: 32 }}>
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand-group">
            <div className="brand-logo" aria-label="MassBunk logo">
              <MassBunkLogo size={24} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, lineHeight: 1.1 }}>MassBunk Admin</div>
              <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                Created by Venkata Charan (24HM1A30A5) · {adminEmail}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={loadOverview}>
              <RefreshCw size={13} /> Refresh
            </button>
            <button type="button" className="btn btn-sm btn-absent" onClick={() => setConfirmSignOut(true)}>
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
          <div className="card">Loading student roster &amp; attendance...</div>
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

            {/* Tabular Attendance & Registration Explorer */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Users size={18} /> Everyone&apos;s Attendance &amp; Accounts
                </h3>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-sm btn-primary" onClick={handleExportCsv}>
                    <Download size={13} /> Export CSV
                  </button>
                  <button type="button" className="btn btn-sm" onClick={handleExportPrintTable}>
                    <Printer size={13} /> Print / PDF Table
                  </button>
                </div>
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
                      ['all', 'All', <Users size={12} key="u" />],
                      ['registered', 'Registered', <CheckCircle2 size={12} key="r" />],
                      ['unregistered', 'Not Registered', <XCircle size={12} key="nr" />],
                      ['B', 'Sec B', <Building2 size={12} key="b" />],
                      ['C', 'Sec C', <Building2 size={12} key="c" />],
                    ] as const
                  ).map(([val, label, icon]) => (
                    <button
                      key={val}
                      type="button"
                      className={`btn btn-sm ${filter === val ? 'btn-primary' : ''}`}
                      onClick={() => setFilter(val)}
                    >
                      {icon} {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Tabular View */}
              <div style={{ overflowX: 'auto', maxHeight: 540, overflowY: 'auto' }}>
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: 12,
                    minWidth: 940,
                  }}
                >
                  <thead>
                    <tr style={{ background: 'var(--surface-muted)', position: 'sticky', top: 0, zIndex: 2 }}>
                      {[
                        'Roll No',
                        'Status',
                        'Name',
                        'Email',
                        'Sec',
                        'Attended / Completed',
                        'Absent',
                        'Attendance %',
                        'Policy Status',
                        'Points',
                        'Password / Actions',
                      ].map((h) => (
                        <th
                          key={h}
                          style={{
                            padding: '9px 8px',
                            textAlign: 'left',
                            border: '1px solid var(--border)',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoster.map((st) => (
                      <React.Fragment key={st.rollNumber}>
                        <tr>
                          <td
                            className="mono"
                            style={{ padding: '8px', border: '1px solid var(--border)', fontWeight: 700 }}
                          >
                            {st.rollNumber}
                          </td>
                          <td style={{ padding: '8px', border: '1px solid var(--border)' }}>
                            {st.registered ? (
                              <span className="badge badge-present">
                                <CheckCircle2 size={11} /> Registered
                              </span>
                            ) : (
                              <span className="badge badge-neutral">
                                <XCircle size={11} /> Not Registered
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '8px', border: '1px solid var(--border)', fontWeight: 600 }}>
                            {st.name ?? '—'}
                          </td>
                          <td
                            className="mono"
                            style={{ padding: '8px', border: '1px solid var(--border)', fontSize: 11 }}
                          >
                            {st.email ?? '—'}
                          </td>
                          <td style={{ padding: '8px', border: '1px solid var(--border)' }}>
                            {st.section ? (
                              <span className="badge badge-primary">Sec {st.section}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td
                            className="mono"
                            style={{ padding: '8px', border: '1px solid var(--border)' }}
                          >
                            {st.registered ? `${st.attendedPeriods} / ${st.completedPeriods}` : '—'}
                          </td>
                          <td
                            className="mono"
                            style={{ padding: '8px', border: '1px solid var(--border)' }}
                          >
                            {st.registered ? st.absentPeriods : '—'}
                          </td>
                          <td
                            className="mono"
                            style={{ padding: '8px', border: '1px solid var(--border)', fontWeight: 800 }}
                          >
                            {st.percentage !== null ? `${st.percentage.toFixed(1)}%` : '—'}
                          </td>
                          <td style={{ padding: '8px', border: '1px solid var(--border)' }}>
                            <span className={`badge ${st.policyClass}`}>{st.policyLabel}</span>
                          </td>
                          <td
                            className="mono"
                            style={{ padding: '8px', border: '1px solid var(--border)' }}
                          >
                            {st.registered ? (st.points >= 0 ? `+${st.points}` : st.points) : '—'}
                          </td>
                          <td style={{ padding: '8px', border: '1px solid var(--border)' }}>
                            {st.registered ? (
                              <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  title={`Send message to ${st.rollNumber}`}
                                  onClick={() => {
                                    setDirectRoll(st.rollNumber);
                                    document
                                      .getElementById('admin-direct-message-card')
                                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                  }}
                                >
                                  <MessageSquare size={12} /> Message
                                </button>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${st.messagingBlocked ? 'btn-present' : 'btn-absent'}`}
                                  disabled={blockingRoll === st.rollNumber}
                                  title={
                                    st.messagingBlocked
                                      ? `Unblock feedback messaging for ${st.rollNumber}`
                                      : `Block feedback messaging for ${st.rollNumber}`
                                  }
                                  onClick={() =>
                                    handleToggleMessagingBlock(st.rollNumber, !st.messagingBlocked)
                                  }
                                >
                                  <Ban size={12} /> {st.messagingBlocked ? 'Unblock' : 'Block Msgs'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  title={st.passwordStatus ?? ''}
                                  onClick={() => {
                                    setResetRoll(resetRoll === st.rollNumber ? null : st.rollNumber);
                                    setNewPwd('');
                                  }}
                                >
                                  <KeyRound size={12} /> Reset
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-absent"
                                  onClick={() => handleDeleteStudent(st.rollNumber)}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                        {resetRoll === st.rollNumber && (
                          <tr>
                            <td
                              colSpan={11}
                              style={{
                                padding: '8px 10px',
                                border: '1px solid var(--border)',
                                background: 'var(--surface-muted)',
                              }}
                            >
                              <form
                                onSubmit={(e) => handleResetPassword(e, st.rollNumber)}
                                style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
                              >
                                <span style={{ fontSize: 12, fontWeight: 700 }}>
                                  New password for {st.rollNumber} ({st.passwordStatus}):
                                </span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={6}
                                  pattern="\d{6}"
                                  className="input mono"
                                  style={{ width: 220, minHeight: 36, padding: '6px 10px' }}
                                  placeholder="6-digit PIN (numbers only)"
                                  value={newPwd}
                                  onChange={(e) => setNewPwd(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                  required
                                />
                                <button type="submit" className="btn btn-sm btn-primary">
                                  <Save size={13} /> Save Password
                                </button>
                              </form>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Send Individual Message to Student */}
            <div className="card" id="admin-direct-message-card">
              <div className="card-header">
                <h3 className="card-title">
                  <Send size={18} /> Message Individual Student
                </h3>
                <span className="badge badge-primary mono">
                  {data.registeredCount} Registered
                </span>
              </div>
              <form
                onSubmit={handleSendDirectMessage}
                style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    className="select"
                    value={directRoll}
                    onChange={(e) => setDirectRoll(e.target.value)}
                    style={{ maxWidth: 320, minHeight: 40 }}
                    required
                  >
                    <option value="">Select registered student...</option>
                    {data.roster
                      .filter((r) => r.registered)
                      .map((r) => (
                        <option key={r.rollNumber} value={r.rollNumber}>
                          {r.rollNumber} — {r.name} (Sec {r.section})
                        </option>
                      ))}
                  </select>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {directMsg.length}/500
                  </span>
                </div>
                <textarea
                  className="textarea"
                  rows={2}
                  maxLength={500}
                  placeholder="Write a direct message to the selected student (delivered live to their Home dashboard)..."
                  value={directMsg}
                  onChange={(e) => setDirectMsg(e.target.value.slice(0, 500))}
                  required
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={sendingDirect || !directRoll || !directMsg.trim()}
                  >
                    <Send size={14} /> {sendingDirect ? 'Sending...' : 'Send Message'}
                  </button>
                </div>
              </form>

              {(data.adminMessages?.length ?? 0) > 0 && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                    RECENT SENT ADMIN MESSAGES ({data.adminMessages!.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                    {data.adminMessages!.slice(0, 15).map((m) => (
                      <div
                        key={m.id}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 10,
                          border: '1px solid var(--border)',
                          background: 'var(--surface-muted)',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 3, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <strong className="mono">{m.rollNumber}</strong>
                            <span className="badge badge-neutral" style={{ fontSize: 10 }}>
                              {m.feedbackId ? 'Feedback Reply' : 'Direct'}
                            </span>
                            <span className={`badge ${m.isRead ? 'badge-present' : 'badge-pending'}`} style={{ fontSize: 10 }}>
                              {m.isRead ? 'Read' : 'Unread'}
                            </span>
                          </div>
                          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {new Date(m.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div>{m.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
                  {data.feedbacks.map((fb) => {
                    const studentRow = rosterByRoll.get(fb.rollNumber);
                    const isBlocked = Boolean(studentRow?.messagingBlocked);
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong className="mono">{fb.rollNumber}</strong>
                          {isBlocked && (
                            <span className="badge badge-absent" style={{ fontSize: 10 }}>
                              <Ban size={10} /> Blocked
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {new Date(fb.createdAt).toLocaleString()}
                          </span>
                          <button
                            type="button"
                            className={`btn btn-sm ${isBlocked ? 'btn-present' : 'btn-absent'}`}
                            disabled={blockingRoll === fb.rollNumber}
                            onClick={() => handleToggleMessagingBlock(fb.rollNumber, !isBlocked)}
                          >
                            <Ban size={12} /> {isBlocked ? 'Unblock' : 'Block'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              if (replyFeedbackId === fb.id) {
                                setReplyFeedbackId(null);
                                setReplyText('');
                              } else {
                                setReplyFeedbackId(fb.id);
                                setReplyText(fb.adminReply || '');
                              }
                            }}
                          >
                            <Send size={12} /> {fb.adminReply ? 'Update Reply' : 'Reply'}
                          </button>
                        </div>
                      </div>
                      <div>{fb.message}</div>

                      {fb.adminReply && (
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
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2, gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ color: 'var(--badge-primary-text)' }}>Admin Reply</strong>
                            {fb.adminRepliedAt && (
                              <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                {new Date(fb.adminRepliedAt).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div>{fb.adminReply}</div>
                        </div>
                      )}

                      {replyFeedbackId === fb.id && (
                        <form
                          onSubmit={(e) => handleSendFeedbackReply(e, fb.rollNumber, fb.id)}
                          style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}
                        >
                          <textarea
                            className="textarea"
                            rows={2}
                            maxLength={500}
                            placeholder={`Reply to ${fb.rollNumber} (max 500 chars)...`}
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value.slice(0, 500))}
                            required
                          />
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setReplyFeedbackId(null);
                                setReplyText('');
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="btn btn-sm btn-primary"
                              disabled={sendingReply || !replyText.trim()}
                            >
                              <Send size={12} /> {sendingReply ? 'Sending...' : 'Send Reply'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : null}

        <div className="alert alert-info" style={{ fontSize: 12 }}>
          <Shield size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            Passwords are stored securely using salted <code>scrypt</code> hashes. Attendance
            totals shown above use the live semester timetable (counting marked Present/Absent
            records and always-present Sports/Library; unmarked classes remain Pending).
          </span>
        </div>
      </div>

      {confirmSignOut && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-signout-confirm-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(5, 8, 18, 0.58)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'grid',
            placeItems: 'center',
            padding: 16,
          }}
        >
          <div className="card" style={{ maxWidth: 380, width: '100%' }}>
            <h3 id="admin-signout-confirm-title" style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>
              Sign Out?
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
              Are you sure you want to sign out of MassBunk Admin?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmSignOut(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-absent active"
                onClick={() => {
                  setConfirmSignOut(false);
                  handleLogout();
                }}
              >
                <LogOut size={14} /> Yes, Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
