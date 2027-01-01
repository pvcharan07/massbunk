import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Building2,
  CalendarRange,
  CheckCircle2,
  Edit3,
  GraduationCap,
  Hash,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  Moon,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SectionId, SectionTimetable, StudentStore } from '../types';
import {
  apiChangePassword,
  apiResetForgotPassword,
  apiVerifyForgotEmail,
} from '../utils/api';
import { deriveLastWorkingDayFromEffective } from '../utils/attendance';
import { BgThemeId, SavedWallpaper } from './MarbleWaterBg';

interface ProfilePageProps {
  store: StudentStore;
  timetable: SectionTimetable;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  bgTheme: BgThemeId;
  onSetBgTheme: (t: BgThemeId) => void;
  iosGlass: boolean;
  onToggleIosGlass: () => void;
  customWallpaper: string | null;
  adaptWallpaperColors: boolean;
  onToggleAdaptWallpaperColors: () => void;
  savedWallpapers: SavedWallpaper[];
  onSetWallpaper: (wp: string | null) => void;
  onAddSavedWallpaper: (dataUrl: string, label?: string) => void;
  onDeleteSavedWallpaper: (id: string) => void;
  onUpdateProfile: (patch: Partial<StudentStore['profile']>) => Promise<void> | void;
  onSignOut: () => void;
}

const ANIMATED_BG_THEMES: Array<{ id: BgThemeId; label: string; swatch: string }> = [
  { id: 'marble', label: 'Marble Gold', swatch: 'linear-gradient(135deg, #fbbf24, #78350f)' },
  { id: 'ocean', label: 'Ocean Flow', swatch: 'linear-gradient(135deg, #38bdf8, #0369a1)' },
  { id: 'forest', label: 'Emerald Forest', swatch: 'linear-gradient(135deg, #34d399, #065f46)' },
  { id: 'sunset', label: 'Royal Sunset', swatch: 'linear-gradient(135deg, #fb7185, #b45309)' },
  { id: 'aurora', label: 'Midnight Aurora', swatch: 'linear-gradient(135deg, #2dd4bf, #a855f7)' },
  { id: 'lavender', label: 'Cosmic Lavender', swatch: 'linear-gradient(135deg, #c084fc, #6366f1)' },
  { id: 'indigo', label: 'Cyber Indigo', swatch: 'linear-gradient(135deg, #818cf8, #0ea5e9)' },
  { id: 'rose', label: 'Rose Quartz', swatch: 'linear-gradient(135deg, #f472b6, #e11d48)' },
];

const IOS_WALLPAPER_PRESETS: Array<{ name: string; value: string }> = [
  {
    name: 'Aurora Silk',
    value:
      'radial-gradient(circle at 18% 20%, #38bdf8 0%, transparent 45%), radial-gradient(circle at 82% 24%, #a855f7 0%, transparent 48%), radial-gradient(circle at 50% 82%, #f43f5e 0%, transparent 52%), linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #311042 100%)',
  },
  {
    name: 'Ocean Dusk',
    value:
      'radial-gradient(circle at 20% 25%, #2dd4bf 0%, transparent 48%), radial-gradient(circle at 80% 75%, #3b82f6 0%, transparent 52%), linear-gradient(145deg, #042f2e 0%, #0f172a 55%, #172554 100%)',
  },
  {
    name: 'Royal Ember',
    value:
      'radial-gradient(circle at 22% 18%, #fbbf24 0%, transparent 46%), radial-gradient(circle at 80% 70%, #ea580c 0%, transparent 50%), linear-gradient(135deg, #1c1917 0%, #431407 52%, #0f172a 100%)',
  },
  {
    name: 'Emerald Mist',
    value:
      'radial-gradient(circle at 25% 20%, #34d399 0%, transparent 48%), radial-gradient(circle at 75% 80%, #06b6d4 0%, transparent 50%), linear-gradient(145deg, #022c22 0%, #064e3b 50%, #0c4a6e 100%)',
  },
];

export const ProfilePage: React.FC<ProfilePageProps> = ({
  store,
  timetable,
  theme,
  onToggleTheme,
  bgTheme,
  onSetBgTheme,
  iosGlass,
  onToggleIosGlass,
  customWallpaper,
  adaptWallpaperColors,
  onToggleAdaptWallpaperColors,
  savedWallpapers,
  onSetWallpaper,
  onAddSavedWallpaper,
  onDeleteSavedWallpaper,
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

  // Password & Security states
  const [pwdMode, setPwdMode] = useState<'change' | 'forgot'>('change');
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotToken, setForgotToken] = useState<string | null>(null);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleWallpaperUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWallpaperError(null);
    const reader = new FileReader();
    reader.onerror = () => setWallpaperError('Could not read the selected file.');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        setWallpaperError('Unsupported image format. Please choose a JPG, PNG, or WebP image.');
      img.onload = () => {
        try {
          const maxSide = 1280;
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.8);
          const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 18) || undefined;
          onAddSavedWallpaper(compressed, cleanName);
        } catch {
          setWallpaperError('Failed to process image wallpaper.');
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdErr(null);
    setPwdMsg(null);
    if (!/^\d{6}$/.test(curPwd)) {
      setPwdErr('Current password must be 6 numeric digits.');
      return;
    }
    if (!/^\d{6}$/.test(newPwd)) {
      setPwdErr('New password must be exactly 6 numeric digits (0–9).');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdErr('New password and confirmation do not match.');
      return;
    }
    setPwdLoading(true);
    try {
      await apiChangePassword(curPwd, newPwd);
      setCurPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setPwdMsg('Password changed successfully!');
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setPwdLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdErr(null);
    setPwdMsg(null);
    setPwdLoading(true);
    try {
      if (!forgotToken) {
        const res = await apiVerifyForgotEmail(
          profile.rollNumber,
          forgotEmail.trim().toLowerCase()
        );
        setForgotToken(res.resetToken);
        setNewPwd('');
        setConfirmPwd('');
        setPwdMsg('Email matched! Enter your new 6-digit password below.');
      } else {
        if (!/^\d{6}$/.test(newPwd)) {
          setPwdErr('New password must be exactly 6 numeric digits (0–9).');
          setPwdLoading(false);
          return;
        }
        if (newPwd !== confirmPwd) {
          setPwdErr('New password and confirmation do not match.');
          setPwdLoading(false);
          return;
        }
        await apiResetForgotPassword(
          profile.rollNumber,
          forgotEmail.trim().toLowerCase(),
          forgotToken,
          newPwd
        );
        setForgotToken(null);
        setForgotEmail('');
        setNewPwd('');
        setConfirmPwd('');
        setPwdMsg('Password reset successfully!');
      }
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Failed to verify or reset password.');
    } finally {
      setPwdLoading(false);
    }
  };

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
                    <Building2 size={14} /> AI&amp;DS Section {sec}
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
                <X size={14} /> Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                <Save size={15} /> Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Themes, Your Wallpapers & Optional iOS Liquid Glass */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <ImageIcon size={18} /> Themes &amp; Wallpapers
          </h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="badge badge-primary">
              {customWallpaper ? 'Custom Wallpaper' : `Theme: ${bgTheme.toUpperCase()}`}
            </span>
            {iosGlass && (
              <span className="badge badge-present">
                <Sparkles size={12} /> iOS Glass On
              </span>
            )}
          </div>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
          Pick a refined animated theme or upload a photo to save in <strong>Your Wallpapers</strong>.
          Toggle <strong>iOS Liquid Glass</strong> separately whenever you want frosted glass cards.
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <button type="button" className="btn btn-sm" onClick={onToggleTheme}>
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${iosGlass ? 'btn-primary' : ''}`}
            onClick={onToggleIosGlass}
          >
            <Sparkles size={14} /> iOS Liquid Glass: {iosGlass ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} /> Add Wallpaper
          </button>
          {customWallpaper && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${adaptWallpaperColors ? 'btn-primary' : ''}`}
                onClick={onToggleAdaptWallpaperColors}
              >
                <Palette size={14} /> Adapt Colors to Wallpaper:{' '}
                {adaptWallpaperColors ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-absent"
                onClick={() => onSetWallpaper(null)}
              >
                <RotateCcw size={14} /> Use Animated Theme
              </button>
            </>
          )}
        </div>

        {wallpaperError && (
          <div className="alert alert-error" style={{ marginBottom: 10 }}>
            <AlertCircle size={15} />
            <span>{wallpaperError}</span>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleWallpaperUpload}
          style={{ display: 'none' }}
        />

        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
          REFINED ANIMATED THEMES
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
          {ANIMATED_BG_THEMES.map((t) => {
            const active = !customWallpaper && bgTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                onClick={() => onSetBgTheme(t.id)}
                style={{ justifyContent: 'flex-start', padding: '8px 10px' }}
              >
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 6,
                    background: t.swatch,
                    border: '1px solid rgba(255,255,255,0.45)',
                    flexShrink: 0,
                  }}
                />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
          YOUR WALLPAPERS ({savedWallpapers.length})
        </div>
        {savedWallpapers.length === 0 ? (
          <div className="alert alert-info" style={{ marginBottom: 14, fontSize: 12 }}>
            <ImageIcon size={15} />
            <span>No uploaded wallpapers saved yet. Click Add Wallpaper above to save yours here.</span>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
            {savedWallpapers.map((wp) => {
              const active = customWallpaper === wp.value;
              return (
                <div
                  key={wp.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: 6,
                    borderRadius: 12,
                    border: active ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                    background: 'var(--surface-muted)',
                  }}
                >
                  <button
                    type="button"
                    className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                    onClick={() => onSetWallpaper(wp.value)}
                    style={{ flex: 1, justifyContent: 'flex-start', padding: '6px 8px', minWidth: 0 }}
                  >
                    <img
                      src={wp.value}
                      alt={wp.name}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {wp.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-absent"
                    aria-label={`Delete ${wp.name}`}
                    onClick={() => onDeleteSavedWallpaper(wp.id)}
                    style={{ padding: '6px 8px', flexShrink: 0 }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
          STATIC GRADIENT WALLPAPERS
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {IOS_WALLPAPER_PRESETS.map((preset) => {
            const active = customWallpaper === preset.value;
            return (
              <button
                key={preset.name}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                onClick={() => onSetWallpaper(preset.value)}
                style={{ justifyContent: 'flex-start', padding: '8px 10px' }}
              >
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 6,
                    background: preset.value,
                    border: '1px solid rgba(255,255,255,0.45)',
                    flexShrink: 0,
                  }}
                />
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Password & Security (Change Password + Forgot Password) */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <KeyRound size={18} /> Password &amp; Security
          </h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${pwdMode === 'change' ? 'btn-primary' : ''}`}
              onClick={() => {
                setPwdMode('change');
                setForgotToken(null);
                setPwdErr(null);
                setPwdMsg(null);
              }}
            >
              <KeyRound size={13} /> Change Password
            </button>
            <button
              type="button"
              className={`btn btn-sm ${pwdMode === 'forgot' ? 'btn-primary' : ''}`}
              onClick={() => {
                setPwdMode('forgot');
                setForgotToken(null);
                setPwdErr(null);
                setPwdMsg(null);
              }}
            >
              <MailCheck size={13} /> Forgot Password
            </button>
          </div>
        </div>

        {pwdMsg && (
          <div className="alert alert-success" style={{ marginBottom: 12 }}>
            <CheckCircle2 size={16} />
            <span>{pwdMsg}</span>
          </div>
        )}
        {pwdErr && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>
            <AlertCircle size={16} />
            <span>{pwdErr}</span>
          </div>
        )}

        {pwdMode === 'change' ? (
          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field">
              <label htmlFor="cur-pwd">Current Password (6 Digits)</label>
              <input
                id="cur-pwd"
                type="password"
                inputMode="numeric"
                maxLength={6}
                pattern="\d{6}"
                className="input mono"
                placeholder="Enter current 6-digit PIN"
                value={curPwd}
                onChange={(e) => {
                  setCurPwd(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setPwdErr(null);
                }}
                required
              />
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="new-pwd">New Password (6 Digits)</label>
                <input
                  id="new-pwd"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{6}"
                  className="input mono"
                  placeholder="6 numeric digits"
                  value={newPwd}
                  onChange={(e) => {
                    setNewPwd(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setPwdErr(null);
                  }}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="confirm-pwd">Confirm New Password</label>
                <input
                  id="confirm-pwd"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{6}"
                  className="input mono"
                  placeholder="Re-enter 6 digits"
                  value={confirmPwd}
                  onChange={(e) => {
                    setConfirmPwd(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setPwdErr(null);
                  }}
                  required
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={pwdLoading}>
              <Lock size={14} /> {pwdLoading ? 'Updating...' : 'Update 6-Digit Password'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleForgotPasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field">
              <label htmlFor="forgot-email">
                Enter Registered Email for <span className="mono">{profile.rollNumber}</span>
              </label>
              <input
                id="forgot-email"
                type="email"
                className="input"
                placeholder="Enter your registered personal email"
                value={forgotEmail}
                disabled={Boolean(forgotToken)}
                onChange={(e) => {
                  setForgotEmail(e.target.value);
                  setPwdErr(null);
                }}
                required
              />
            </div>

            {forgotToken && (
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="forgot-new-pwd">New Password (6 Digits)</label>
                  <input
                    id="forgot-new-pwd"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="\d{6}"
                    className="input mono"
                    placeholder="6 numeric digits"
                    value={newPwd}
                    onChange={(e) => {
                      setNewPwd(e.target.value.replace(/\D/g, '').slice(0, 6));
                      setPwdErr(null);
                    }}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="forgot-confirm-pwd">Confirm New Password</label>
                  <input
                    id="forgot-confirm-pwd"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="\d{6}"
                    className="input mono"
                    placeholder="Re-enter 6 digits"
                    value={confirmPwd}
                    onChange={(e) => {
                      setConfirmPwd(e.target.value.replace(/\D/g, '').slice(0, 6));
                      setPwdErr(null);
                    }}
                    required
                  />
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={pwdLoading}>
              <KeyRound size={14} />{' '}
              {pwdLoading
                ? 'Please wait...'
                : forgotToken
                ? 'Save New Password'
                : 'Verify Registered Email'}
            </button>
          </form>
        )}
      </div>

      {/* Bottom Sign Out Card */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Account Session</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Signed in persistently as {profile.rollNumber}
          </div>
        </div>
        <button
          type="button"
          className="btn btn-absent"
          onClick={() => setConfirmSignOut(true)}
        >
          <LogOut size={15} /> Sign Out
        </button>
      </div>

      {confirmSignOut && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-signout-confirm-title"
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
            <h3 id="student-signout-confirm-title" style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>
              Sign Out?
            </h3>
            <p style={{ margin: '0 0 16px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
              Are you sure you want to sign out of {profile.rollNumber}?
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
                  onSignOut();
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
