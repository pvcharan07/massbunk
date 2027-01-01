import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronDown,
  Info,
  KeyRound,
  Lock,
  LogIn,
  Shield,
  UserPlus,
} from 'lucide-react';
import { SectionId, StudentStore } from '../types';
import { MassBunkLogo } from './MassBunkLogo';
import {
  apiAdminLogin,
  apiLogin,
  apiRegister,
  apiResetForgotPassword,
  apiVerifyForgotEmail,
  getLastLoginHints,
} from '../utils/api';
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
  const [mode, setMode] = useState<'login' | 'register' | 'admin' | 'forgot'>('login');
  const [rollNumber, setRollNumber] = useState(() => getLastLoginHints()?.rollNumber ?? '');
  const [email, setEmail] = useState(() => getLastLoginHints()?.email ?? '');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [forgotResetToken, setForgotResetToken] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [section, setSection] = useState<SectionId>('B');
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [rollDropdownOpen, setRollDropdownOpen] = useState(false);
  const [rollFilterActive, setRollFilterActive] = useState(false);
  const rollPickerRef = useRef<HTMLDivElement>(null);

  const normalizedRoll = normalizeRollNumber(rollNumber);
  const rollValid = normalizedRoll.length > 0 && isValidAllowedRollNumber(normalizedRoll);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (rollPickerRef.current && !rollPickerRef.current.contains(e.target as Node)) {
        setRollDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRollDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const visibleRolls = useMemo(() => {
    if (!rollFilterActive || !normalizedRoll) return ALLOWED_ROLL_NUMBERS;
    const matches = ALLOWED_ROLL_NUMBERS.filter((r) => r.includes(normalizedRoll));
    return matches.length > 0 ? matches : ALLOWED_ROLL_NUMBERS;
  }, [rollFilterActive, normalizedRoll]);

  const handleRollChange = (val: string) => {
    const upper = val.toUpperCase();
    setRollNumber(upper);
    setRollFilterActive(true);
    setRollDropdownOpen(true);
    setForgotResetToken(null);
    setError(null);
    setSuccessMsg(null);
    if (isValidAllowedRollNumber(upper) && mode === 'register') {
      setSection(suggestSectionForRoll(upper));
    }
  };

  const handlePickRoll = (roll: string) => {
    setRollNumber(roll);
    setRollFilterActive(false);
    setRollDropdownOpen(false);
    setForgotResetToken(null);
    setError(null);
    setSuccessMsg(null);
    if (mode === 'register') {
      setSection(suggestSectionForRoll(roll));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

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
        'Roll number must be in 24HM1A3001–24HM1A30G7 or 25HM5A3001–25HM5A3011.'
      );
      return;
    }

    const emailCheck = validateStudentEmail(email, normalizedRoll);
    if (!emailCheck.valid) {
      setError(emailCheck.reason ?? 'Invalid email address.');
      return;
    }

    if (mode === 'forgot') {
      setLoading(true);
      try {
        if (!forgotResetToken) {
          const verified = await apiVerifyForgotEmail(normalizedRoll, emailCheck.normalizedEmail);
          setForgotResetToken(verified.resetToken);
          setPassword('');
          setConfirmPassword('');
          setSuccessMsg('Email matched! Enter your new 6-digit numeric password below.');
        } else {
          if (!/^\d{6}$/.test(password)) {
            setError('New password must be exactly 6 numeric digits (0–9).');
            setLoading(false);
            return;
          }
          if (password !== confirmPassword) {
            setError('New password and confirmation do not match.');
            setLoading(false);
            return;
          }
          await apiResetForgotPassword(
            normalizedRoll,
            emailCheck.normalizedEmail,
            forgotResetToken,
            password
          );
          setForgotResetToken(null);
          setPassword('');
          setConfirmPassword('');
          setMode('login');
          setSuccessMsg('Password updated! Please sign in with your new 6-digit password.');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Password reset failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!/^\d{6}$/.test(password)) {
      setError('Password must be exactly 6 numeric digits (0–9).');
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
            style={{ width: 52, height: 52, margin: '0 auto 10px' }}
            aria-label="MassBunk logo"
          >
            <MassBunkLogo size={30} />
          </div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>MassBunk</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
            B.Tech AI &amp; Data Science · Attendance &amp; Safe Bunk Tracker
          </p>
          <div style={{ marginTop: 6 }}>
            <span className="badge badge-primary">Created by Venkata Charan (24HM1A30A5)</span>
          </div>
        </div>

        <div className="card auth-card">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 18 }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'login' || mode === 'forgot' ? 'btn-primary' : ''}`}
              onClick={() => {
                setMode('login');
                setForgotResetToken(null);
                setPassword((p) => p.replace(/\D/g, '').slice(0, 6));
                setError(null);
                setSuccessMsg(null);
              }}
            >
              <LogIn size={14} /> Sign In
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'register' ? 'btn-primary' : ''}`}
              onClick={() => {
                setMode('register');
                setForgotResetToken(null);
                setPassword((p) => p.replace(/\D/g, '').slice(0, 6));
                setError(null);
                setSuccessMsg(null);
              }}
            >
              <UserPlus size={14} /> Register
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'admin' ? 'btn-primary' : ''}`}
              onClick={() => {
                setMode('admin');
                setForgotResetToken(null);
                setEmail('');
                setPassword('');
                setError(null);
                setSuccessMsg(null);
              }}
            >
              <Shield size={14} /> Admin
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {mode !== 'admin' && (
              <div className="alert alert-info" style={{ padding: '10px 12px', fontSize: 12.5, alignItems: 'center' }}>
                <Info size={15} style={{ flexShrink: 0 }} />
                <span>
                  {mode === 'forgot'
                    ? 'Forgot Password: Enter your roll number & registered email. New password option unlocks only if your email matches.'
                    : (
                      <>
                        <strong>Note:</strong> Please kindly login with your roll number &amp; email only.
                      </>
                    )}
                </span>
              </div>
            )}

            {mode !== 'admin' && (
              <div className="field" ref={rollPickerRef}>
                <label htmlFor="roll-input">Roll Number (Allowed AI &amp; DS Batch Only)</label>
                <div className="roll-dropdown-wrap">
                  <input
                    id="roll-input"
                    className="input mono roll-dropdown-input"
                    placeholder="Select or type roll no. (e.g. 24HM1A30A5)"
                    value={rollNumber}
                    autoComplete="off"
                    onChange={(e) => handleRollChange(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="roll-dropdown-toggle"
                    aria-label="Show roll numbers list"
                    aria-expanded={rollDropdownOpen}
                    onClick={() => {
                      setRollFilterActive(false);
                      setRollDropdownOpen((prev) => !prev);
                    }}
                  >
                    <ChevronDown
                      size={17}
                      style={{
                        transform: rollDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.18s ease',
                      }}
                    />
                  </button>

                  {rollDropdownOpen && (
                    <div className="roll-dropdown-menu" role="listbox" aria-label="Allowed Roll Numbers">
                      <div className="roll-dropdown-header">
                        <span>
                          {rollFilterActive && visibleRolls.length < ALLOWED_ROLL_NUMBERS.length
                            ? `${visibleRolls.length} matching roll numbers`
                            : `All ${ALLOWED_ROLL_NUMBERS.length} Allowed Roll Numbers`}
                        </span>
                        {rollFilterActive && visibleRolls.length < ALLOWED_ROLL_NUMBERS.length && (
                          <button
                            type="button"
                            className="roll-dropdown-showall"
                            onClick={() => setRollFilterActive(false)}
                          >
                            Show all
                          </button>
                        )}
                      </div>
                      {visibleRolls.map((r) => {
                        const selected = r === normalizedRoll;
                        return (
                          <button
                            key={r}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className={`roll-dropdown-item mono ${selected ? 'selected' : ''}`}
                            onClick={() => handlePickRoll(r)}
                          >
                            <span>{r}</span>
                            <span className="roll-dropdown-tag">
                              {r.startsWith('25HM5A') ? 'Lateral' : 'Regular'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {rollNumber.length === 0 ? (
                    <span style={{ color: 'var(--text-muted)' }}>
                      Allowed: 24HM1A3001–24HM1A30G7 and 25HM5A3001–25HM5A3011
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
                {mode === 'admin' ? 'Admin Email' : mode === 'forgot' ? 'Registered Personal Email' : 'Personal Email'}
              </label>
              <input
                id="email-input"
                type="email"
                className="input"
                placeholder={mode === 'admin' ? 'Enter admin email' : 'e.g. yourname@gmail.com'}
                value={email}
                disabled={mode === 'forgot' && Boolean(forgotResetToken)}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setForgotResetToken(null);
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
                      <Building2 size={14} /> AI&amp;DS Section {sec}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(mode !== 'forgot' || Boolean(forgotResetToken)) && (
              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <label htmlFor="password-input">
                    {mode === 'admin'
                      ? 'Password'
                      : mode === 'forgot'
                      ? 'New Password (6 Numeric Digits Only)'
                      : 'Password (6 Numeric Digits Only)'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setForgotResetToken(null);
                        setPassword('');
                        setConfirmPassword('');
                        setError(null);
                        setSuccessMsg(null);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--primary)',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <KeyRound size={12} /> Forgot Password?
                    </button>
                  )}
                </div>
                <input
                  id="password-input"
                  type="password"
                  inputMode={mode === 'admin' ? 'text' : 'numeric'}
                  maxLength={mode === 'admin' ? undefined : 6}
                  pattern={mode === 'admin' ? undefined : '\\d{6}'}
                  className={`input ${mode === 'admin' ? '' : 'mono'}`}
                  placeholder={mode === 'admin' ? 'Enter admin password' : 'Enter 6-digit PIN (e.g. 123456)'}
                  value={password}
                  onChange={(e) => {
                    const next =
                      mode === 'admin'
                        ? e.target.value
                        : e.target.value.replace(/\D/g, '').slice(0, 6);
                    setPassword(next);
                    setError(null);
                  }}
                  required
                />
                {mode !== 'admin' && (
                  <div style={{ fontSize: 12 }}>
                    {/^\d{6}$/.test(password) ? (
                      <span style={{ color: 'var(--emerald)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <CheckCircle2 size={13} /> 6/6 numeric digits
                      </span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>
                        Numbers only · {password.length}/6 digits
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {mode === 'forgot' && Boolean(forgotResetToken) && (
              <div className="field">
                <label htmlFor="confirm-password-input">Confirm New 6-Digit Password</label>
                <input
                  id="confirm-password-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{6}"
                  className="input mono"
                  placeholder="Re-enter 6-digit PIN"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError(null);
                  }}
                  required
                />
              </div>
            )}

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

            {successMsg && (
              <div className="alert alert-success">
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{successMsg}</span>
              </div>
            )}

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
              {mode === 'forgot' ? <KeyRound size={15} /> : <Lock size={15} />}
              {loading
                ? 'Please wait...'
                : mode === 'admin'
                ? 'Sign In as Admin'
                : mode === 'forgot'
                ? forgotResetToken
                  ? 'Save New Password'
                  : 'Verify Email'
                : mode === 'login'
                ? 'Sign In to MassBunk'
                : 'Create Student Account'}
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setMode('login');
                  setForgotResetToken(null);
                  setPassword('');
                  setConfirmPassword('');
                  setError(null);
                  setSuccessMsg(null);
                }}
              >
                <ArrowLeft size={14} /> Back to Sign In
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
