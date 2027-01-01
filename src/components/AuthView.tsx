import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Lock, LogIn, Shield, UserPlus } from 'lucide-react';
import { SectionId, StudentStore } from '../types';
import { apiAdminLogin, apiLogin, apiRegister, getLastLoginHints } from '../utils/api';
import {
  ALLOWED_ROLL_NUMBERS,
  isValidAllowedRollNumber,
  normalizeRollNumber,
  suggestSectionForRoll,
  validateStudentEmail,
} from '../utils/rollNumbers';

interface AuthViewProps {
  onAuthenticated: (store: StudentStore) => void;
  onAdminAuthenticated: (adminEmail: string) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthenticated,
  onAdminAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'admin'>('login');
  const [rollNumber, setRollNumber] = useState(() => getLastLoginHints()?.rollNumber ?? '');
  const [email, setEmail] = useState(() => getLastLoginHints()?.email ?? '');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [section, setSection] = useState<SectionId>('B');
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const normalizedRoll = normalizeRollNumber(rollNumber);
  const rollValid = normalizedRoll.length > 0 && isValidAllowedRollNumber(normalizedRoll);

  const handleRollChange = (val: string) => {
    const upper = val.toUpperCase();
    setRollNumber(upper);
    setError(null);
    if (isValidAllowedRollNumber(upper) && mode === 'register') {
      setSection(suggestSectionForRoll(upper));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'admin') {
      if (honeypot.trim() !== '') {
      setError('Automated submission blocked.');
      return;
    }

    setLoading(true);
      try {
        const res = await apiAdminLogin(email.trim().toLowerCase(), password);
        onAdminAuthenticated(res.email);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Admin login failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!isValidAllowedRollNumber(normalizedRoll)) {
      setError(
        'Roll number must be in 24HM1A3001–24HM1A30G7 or 25HM1A3001–25HM1A3011.'
      );
      return;
    }

    const emailCheck = validateStudentEmail(email, normalizedRoll);
    if (!emailCheck.valid) {
      setError(emailCheck.reason ?? 'Invalid email address.');
      return;
    }

    if (password.length < 4) {
      setError('Password must be at least 4 characters.');
      return;
    }

    if (mode === 'register' && !name.trim()) {
      setError('Please enter your full name.');
      return;
    }

    if (honeypot.trim() !== '') {
      setError('Automated submission blocked.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await apiRegister({
          rollNumber: normalizedRoll,
          email: emailCheck.normalizedEmail,
          name: name.trim(),
          password,
          section,
        });
        onAuthenticated(res.store);
      } else {
        const res = await apiLogin({
          rollNumber: normalizedRoll,
          email: emailCheck.normalizedEmail,
          password,
        });
        onAuthenticated(res.store);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px 16px' }}>
      <div style={{ width: '100%', maxWidth: '460px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ textAlign: 'center' }}>
          <div
            className="brand-logo"
            style={{ width: 48, height: 48, margin: '0 auto 10px', fontSize: 20 }}
          >
            MB
          </div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>MassBunk</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
            B.Tech AI &amp; Data Science · Attendance &amp; Safe Bunk Tracker
          </p>
          <div style={{ marginTop: 6 }}>
            <span className="badge badge-primary">Created by Venkata Charan (24HM1A30A5)</span>
          </div>
        </div>

        <div className="card">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 18 }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'login' ? 'btn-primary' : ''}`}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              <LogIn size={14} /> Sign In
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'register' ? 'btn-primary' : ''}`}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
            >
              <UserPlus size={14} /> Register
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'admin' ? 'btn-primary' : ''}`}
              onClick={() => {
                setMode('admin');
                setEmail('');
                setPassword('');
                setError(null);
              }}
            >
              <Shield size={14} /> Admin
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {mode !== 'admin' && (
              <div className="field">
                <label htmlFor="roll-input">Roll Number (Allowed AI &amp; DS Batch Only)</label>
                <input
                  id="roll-input"
                  list="allowed-rolls"
                  className="input mono"
                  placeholder="e.g. 24HM1A3001 or 24HM1A30A5"
                  value={rollNumber}
                  onChange={(e) => handleRollChange(e.target.value)}
                  required
                />
                <datalist id="allowed-rolls">
                  {ALLOWED_ROLL_NUMBERS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
                <div style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {rollNumber.length === 0 ? (
                    <span style={{ color: 'var(--text-muted)' }}>
                      Allowed: 24HM1A3001–24HM1A30G7 and 25HM1A3001–25HM1A3011
                    </span>
                  ) : rollValid ? (
                    <span style={{ color: 'var(--emerald)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={13} /> Valid AI &amp; DS roll number
                    </span>
                  ) : (
                    <span style={{ color: 'var(--rose)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <AlertCircle size={13} /> Outside allowed roll number range
                    </span>
                  )}
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="name-input">Full Name</label>
                <input
                  id="name-input"
                  className="input"
                  placeholder="Enter your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="email-input">
                {mode === 'admin' ? 'Admin Email' : 'Personal Email'}
              </label>
              <input
                id="email-input"
                type="email"
                className="input"
                placeholder={mode === 'admin' ? 'Enter admin email' : 'e.g. yourname@gmail.com'}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                required
              />
            </div>

            {mode === 'register' && (
              <div className="field">
                <label>Section (Determines Your Official Timetable)</label>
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
            )}

            <div className="field">
              <label htmlFor="password-input">Password</label>
              <input
                id="password-input"
                type="password"
                className="input"
                placeholder="Minimum 4 characters"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                required
              />
            </div>

            {/* Hidden honeypot field to block automated bot signups */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
            />

            {error && (
              <div className="alert alert-error">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              style={{ padding: '11px 16px' }}
              disabled={loading}
            >
              <Lock size={15} />
              {loading
                ? 'Please wait...'
                : mode === 'admin'
                ? 'Sign In as Admin'
                : mode === 'login'
                ? 'Sign In to MassBunk'
                : 'Create Student Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
