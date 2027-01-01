import React, { useEffect, useRef, useState } from 'react';
import { Calendar, CheckCircle2, Home, Moon, Sun, User } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthView } from './components/AuthView';
import { HomeDashboard } from './components/HomeDashboard';
import { BgThemeId, MarbleWaterBg, SavedWallpaper } from './components/MarbleWaterBg';
import { MassBunkLogo } from './components/MassBunkLogo';
import { ProfilePage } from './components/ProfilePage';
import { SchedulePage } from './components/SchedulePage';
import { TabPager } from './components/TabPager';
import { getOfficialTimetable } from './data/timetables';
import { AttendanceStatus, SectionTimetable, StudentStore, TimetablePeriod } from './types';
import {
  applyWallpaperPalette,
  clearWallpaperPalette,
  extractWallpaperPalette,
  WallpaperPalette,
} from './utils/wallpaperColors';
import {
  apiFetchMe,
  apiLoadSectionTimetable,
  apiLogout,
  apiMarkAllPeriods,
  apiMarkAdminMessagesRead,
  apiMarkAttendance,
  apiSendFeedback,
  apiSubmitDay,
  apiUndoSubmitDay,
  apiUpdateProfile,
  getAuthToken,
  getAdminToken,
  getCachedMe,
  getCachedTimetable,
  saveLastLoginHints,
  setAdminToken,
  setAuthToken,
  setCachedMe,
} from './utils/api';

type Tab = 'home' | 'schedule' | 'profile';

export const App: React.FC = () => {
  const [store, setStore] = useState<StudentStore | null>(() =>
    getAuthToken() ? getCachedMe() : null
  );
  const [adminEmail, setAdminEmail] = useState<string | null>(() =>
    getAdminToken() ? 'pvcharan975@gmail.com' : null
  );
  const [initializing, setInitializing] = useState(() =>
    Boolean(getAuthToken() && !getCachedMe())
  );
  const [tab, setTab] = useState<Tab>('home');
  const [timetable, setTimetable] = useState<SectionTimetable>(() => {
    const cached = getAuthToken() ? getCachedMe() : null;
    const sec = cached?.profile.section ?? 'B';
    return getCachedTimetable(sec) ?? getOfficialTimetable(sec);
  });
  const [toast, setToast] = useState<string | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('massbunk_theme_v3');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [bgTheme, setBgTheme] = useState<BgThemeId>(() => {
    const saved = localStorage.getItem('massbunk_bg_theme_v1') as BgThemeId | null;
    const allowed: BgThemeId[] = [
      'marble',
      'ocean',
      'forest',
      'sunset',
      'aurora',
      'lavender',
      'indigo',
      'rose',
    ];
    return saved && allowed.includes(saved) ? saved : 'marble';
  });
  const [customWallpaper, setCustomWallpaper] = useState<string | null>(() => {
    try {
      return localStorage.getItem('massbunk_custom_wallpaper_v1');
    } catch {
      return null;
    }
  });
  const [savedWallpapers, setSavedWallpapers] = useState<SavedWallpaper[]>(() => {
    try {
      const raw = localStorage.getItem('massbunk_saved_wallpapers_v1');
      const parsed = raw ? (JSON.parse(raw) as SavedWallpaper[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [iosGlass, setIosGlass] = useState<boolean>(() => {
    try {
      return localStorage.getItem('massbunk_ios_glass_v1') === 'on';
    } catch {
      return false;
    }
  });
  const [adaptWallpaperColors, setAdaptWallpaperColors] = useState<boolean>(() => {
    try {
      return localStorage.getItem('massbunk_adapt_wallpaper_colors_v1') !== 'off';
    } catch {
      return true;
    }
  });
  const [wallpaperPalette, setWallpaperPalette] = useState<WallpaperPalette | null>(null);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const lastMutationAtRef = useRef(0);
  const loadedSectionRef = useRef<string | null>(null);
  const storeRef = useRef<StudentStore | null>(store);
  storeRef.current = store;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('massbunk_theme_v3', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-bg-theme', bgTheme);
    localStorage.setItem('massbunk_bg_theme_v1', bgTheme);
  }, [bgTheme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-wallpaper', customWallpaper ? 'custom' : 'default');
    if (!customWallpaper) {
      document.documentElement.removeAttribute('data-wallpaper-tone');
      setWallpaperPalette(null);
      clearWallpaperPalette();
      try {
        localStorage.removeItem('massbunk_custom_wallpaper_v1');
      } catch {
        // Ignore storage errors
      }
      return;
    }

    try {
      localStorage.setItem('massbunk_custom_wallpaper_v1', customWallpaper);
    } catch {
      // Ignore storage quota errors
    }

    let cancelled = false;
    extractWallpaperPalette(customWallpaper).then((pal) => {
      if (cancelled) return;
      setWallpaperPalette(pal);
      document.documentElement.setAttribute(
        'data-wallpaper-tone',
        pal.isLightImage ? 'light' : 'dark'
      );
    });
    return () => {
      cancelled = true;
    };
  }, [customWallpaper]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'massbunk_adapt_wallpaper_colors_v1',
        adaptWallpaperColors ? 'on' : 'off'
      );
    } catch {
      // Ignore storage errors
    }
    if (customWallpaper && adaptWallpaperColors && wallpaperPalette) {
      applyWallpaperPalette(wallpaperPalette, theme);
    } else {
      clearWallpaperPalette();
    }
  }, [customWallpaper, adaptWallpaperColors, wallpaperPalette, theme]);

  useEffect(() => {
    try {
      localStorage.setItem('massbunk_saved_wallpapers_v1', JSON.stringify(savedWallpapers));
    } catch {
      // Ignore quota errors
    }
  }, [savedWallpapers]);

  useEffect(() => {
    document.documentElement.setAttribute('data-ios-glass', iosGlass ? 'on' : 'off');
    localStorage.setItem('massbunk_ios_glass_v1', iosGlass ? 'on' : 'off');
  }, [iosGlass]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setInitializing(false);
      return;
    }
    apiFetchMe()
      .then((loaded) => {
        setStore(loaded);
        saveLastLoginHints(loaded.profile.rollNumber, loaded.profile.email);
        loadedSectionRef.current = loaded.profile.section;
        return apiLoadSectionTimetable(loaded.profile.section).then(setTimetable);
      })
      .catch((err: Error & { status?: number }) => {
        // Never auto-logout on network/wake-up/5xx errors; only reset if server explicitly rejects token (401)
        if (err?.status === 401) {
          setAuthToken(null);
          setStore(null);
        }
      })
      .finally(() => setInitializing(false));
  }, []);

  useEffect(() => {
    if (store && loadedSectionRef.current !== store.profile.section) {
      loadedSectionRef.current = store.profile.section;
      apiLoadSectionTimetable(store.profile.section)
        .then(setTimetable)
        .catch(() => setTimetable(getOfficialTimetable(store.profile.section)));
    }
  }, [store?.profile.section]);

  // Real-time multi-device / cross-tab SSE subscription
  useEffect(() => {
    const token = getAuthToken();
    if (!store || !token) {
      setRealtimeLive(false);
      return;
    }

    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    es.addEventListener('connected', () => setRealtimeLive(true));
    es.addEventListener('store_updated', () => {
      // Skip redundant fetch caused by our own optimistic mutation within the last 1.5s
      if (Date.now() - lastMutationAtRef.current < 1500) return;
      apiFetchMe()
        .then((fresh) => {
          if (JSON.stringify(fresh) !== JSON.stringify(storeRef.current)) {
            setStore(fresh);
          }
        })
        .catch(() => {});
    });
    es.addEventListener('timetable_updated', () => {
      apiLoadSectionTimetable(store.profile.section)
        .then(setTimetable)
        .catch(() => {});
    });
    es.onerror = () => setRealtimeLive(false);

    return () => {
      es.close();
      setRealtimeLive(false);
    };
  }, [store?.profile.rollNumber, store?.profile.section]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const handleAuthenticated = async (authenticatedStore: StudentStore) => {
    setCachedMe(authenticatedStore);
    saveLastLoginHints(authenticatedStore.profile.rollNumber, authenticatedStore.profile.email);
    loadedSectionRef.current = authenticatedStore.profile.section;
    setStore(authenticatedStore);
    const tt = await apiLoadSectionTimetable(authenticatedStore.profile.section).catch(() =>
      getOfficialTimetable(authenticatedStore.profile.section)
    );
    setTimetable(tt);
    setTab('home');
  };

  const handleSignOut = async () => {
    await apiLogout();
    loadedSectionRef.current = null;
    setStore(null);
  };

  const handleMarkAttendance = async (
    period: TimetablePeriod,
    dateISO: string,
    status: AttendanceStatus
  ) => {
    if (!store) return;
    if (status !== 'present' && status !== 'absent') return;

    const prevStore = store;
    const key = `${dateISO}::${period.id}`;
    const optimisticStore: StudentStore = {
      ...store,
      attendance: {
        ...store.attendance,
        [key]: {
          status,
          updatedAt: new Date().toISOString(),
          subjectCode: period.subjectCode,
          abbr: period.abbr,
          subjectName: period.subjectName,
        },
      },
    };
    lastMutationAtRef.current = Date.now();
    setCachedMe(optimisticStore);
    setStore(optimisticStore);
    showToast(`Saved ${period.abbr} as ${status === 'present' ? 'Present' : 'Absent'} for ${dateISO}`);

    try {
      const updated = await apiMarkAttendance(period, dateISO, status);
      lastMutationAtRef.current = Date.now();
      setCachedMe(updated);
      setStore(updated);
    } catch (err) {
      setCachedMe(prevStore);
      setStore(prevStore);
      showToast(err instanceof Error ? err.message : 'Failed to save attendance');
    }
  };

  const handleMarkAllPeriods = async (
    periods: TimetablePeriod[],
    dateISO: string,
    status: 'present' | 'absent'
  ) => {
    if (!store || periods.length === 0) return;
    const prevStore = store;
    const nowISO = new Date().toISOString();
    const nextAttendance = { ...store.attendance };
    for (const p of periods) {
      nextAttendance[`${dateISO}::${p.id}`] = {
        status,
        updatedAt: nowISO,
        subjectCode: p.subjectCode,
        abbr: p.abbr,
        subjectName: p.subjectName,
      };
    }
    const optimisticStore: StudentStore = {
      ...store,
      attendance: nextAttendance,
    };
    lastMutationAtRef.current = Date.now();
    setCachedMe(optimisticStore);
    setStore(optimisticStore);
    showToast(
      `Marked all ${periods.length} classes ${status === 'present' ? 'Present' : 'Absent'} for ${dateISO}. Click Submit at the bottom to finalize.`
    );

    try {
      const updated = await apiMarkAllPeriods(periods, dateISO, status);
      lastMutationAtRef.current = Date.now();
      setCachedMe(updated);
      setStore(updated);
    } catch (err) {
      setCachedMe(prevStore);
      setStore(prevStore);
      showToast(err instanceof Error ? err.message : 'Failed to update all classes');
    }
  };

  const handleSendFeedback = async (message: string) => {
    if (!store) return;
    lastMutationAtRef.current = Date.now();
    try {
      const updated = await apiSendFeedback(message);
      setCachedMe(updated);
      setStore(updated);
      showToast('Feedback sent to Admin!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send feedback');
      throw err;
    }
  };

  const handleMarkMessagesRead = async () => {
    if (!store) return;
    lastMutationAtRef.current = Date.now();
    const updated = await apiMarkAdminMessagesRead();
    setCachedMe(updated);
    setStore(updated);
  };

  const handleUpdateProfile = async (patch: Partial<StudentStore['profile']>) => {
    if (!store) return;
    lastMutationAtRef.current = Date.now();
    const updated = await apiUpdateProfile(patch);
    setCachedMe(updated);
    setStore(updated);
    if (patch.section) {
      loadedSectionRef.current = patch.section;
      const tt = await apiLoadSectionTimetable(patch.section).catch(() =>
        getOfficialTimetable(patch.section!)
      );
      setTimetable(tt);
    }
    showToast('Profile settings saved');
  };

  const handleSubmitDay = async (
    dateISO: string,
    records: Array<{
      periodId: string;
      status: 'present' | 'absent';
      subjectCode: string;
      abbr: string;
      subjectName: string;
    }>
  ) => {
    if (!store) return;
    const prevStore = store;
    const nowISO = new Date().toISOString();
    const nextAttendance = { ...store.attendance };
    for (const rec of records) {
      nextAttendance[`${dateISO}::${rec.periodId}`] = {
        status: rec.status,
        updatedAt: nowISO,
        subjectCode: rec.subjectCode,
        abbr: rec.abbr,
        subjectName: rec.subjectName,
      };
    }
    const optimisticStore: StudentStore = {
      ...store,
      attendance: nextAttendance,
      submissions: {
        ...store.submissions,
        [dateISO]: nowISO,
      },
    };
    lastMutationAtRef.current = Date.now();
    setCachedMe(optimisticStore);
    setStore(optimisticStore);
    showToast(`Submitted ${dateISO} & added to real attendance! Undo available for 1 day.`);

    try {
      const updated = await apiSubmitDay(dateISO, records);
      lastMutationAtRef.current = Date.now();
      setCachedMe(updated);
      setStore(updated);
    } catch (err) {
      setCachedMe(prevStore);
      setStore(prevStore);
      showToast(err instanceof Error ? err.message : 'Failed to submit day');
    }
  };

  const handleUndoSubmitDay = async (dateISO: string) => {
    if (!store) return;
    const prevStore = store;
    const nextSubs = { ...(store.submissions || {}) };
    delete nextSubs[dateISO];
    const optimisticStore: StudentStore = {
      ...store,
      submissions: nextSubs,
    };
    lastMutationAtRef.current = Date.now();
    setCachedMe(optimisticStore);
    setStore(optimisticStore);
    showToast(`Unlocked ${dateISO} for editing.`);

    try {
      const updated = await apiUndoSubmitDay(dateISO);
      lastMutationAtRef.current = Date.now();
      setCachedMe(updated);
      setStore(updated);
    } catch (err) {
      setCachedMe(prevStore);
      setStore(prevStore);
      showToast(err instanceof Error ? err.message : 'Cannot undo submission');
    }
  };

  const handleUpdateTimetable = (updated: SectionTimetable) => {
    setTimetable(updated);
    showToast(`Updated Section ${updated.section} timetable`);
  };

  if (initializing) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-secondary)' }}>
        Loading MassBunk...
      </div>
    );
  }

  const renderThemeButton = () => (
    <button
      type="button"
      className="btn btn-sm theme-toggle-btn"
      onClick={toggleTheme}
      aria-label="Toggle Dark or Light mode"
      title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
    >
      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      <span className="theme-btn-text">{theme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>
  );

  if (adminEmail) {
    return (
      <>
        <MarbleWaterBg theme={theme} bgTheme={bgTheme} customWallpaper={customWallpaper} />
        <div style={{ position: 'relative', zIndex: 1 }}>
          <AdminPanel
            adminEmail={adminEmail}
            onSignOut={() => {
              setAdminToken(null);
              setAdminEmail(null);
            }}
          />
        </div>
      </>
    );
  }

  if (!store) {
    return (
      <>
        <MarbleWaterBg theme={theme} bgTheme={bgTheme} customWallpaper={customWallpaper} />
        <div style={{ position: 'fixed', top: 12, right: 12, zIndex: 50 }}>
          {renderThemeButton()}
        </div>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <AuthView
            onAuthenticated={handleAuthenticated}
            onAdminAuthenticated={(email) => setAdminEmail(email)}
          />
        </div>
      </>
    );
  }

  const selectNavTab = (nextTab: Tab) => {
    if (nextTab === tab) {
      const pane = document.querySelector(`[data-tab-pane="${nextTab}"]`);
      pane?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setTab(nextTab);
  };

  return (
    <div className="app-shell app-shell-pager">
      <MarbleWaterBg theme={theme} bgTheme={bgTheme} customWallpaper={customWallpaper} />
      <header className="top-bar">
        <div className="top-bar-inner">
          <div className="brand-group">
            <div className="brand-logo" aria-label="MassBunk logo">
              <MassBunkLogo size={24} />
            </div>
            <div className="brand-meta">
              <div className="brand-title-row">
                <span className="brand-name">MassBunk</span>
                {realtimeLive && (
                  <span
                    className="live-dot"
                    title="Connected in real time across devices"
                    aria-label="Live sync active"
                  />
                )}
              </div>
              <div className="brand-credit">
                Created by Venkata Charan (24HM1A30A5)
              </div>
            </div>
          </div>

          <div className="top-bar-actions">
            <span className="badge badge-neutral mono top-roll-badge">
              {store.profile.rollNumber}
            </span>
            {renderThemeButton()}
          </div>
        </div>
      </header>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} color="#34d399" />
          <span>{toast}</span>
        </div>
      )}

      <TabPager
        activeTab={tab}
        onChangeTab={setTab}
        homeNode={
          <HomeDashboard
            store={store}
            timetable={timetable}
            onSendFeedback={handleSendFeedback}
            onMarkMessagesRead={handleMarkMessagesRead}
            onGoToSchedule={() => setTab('schedule')}
            onGoToProfile={() => setTab('profile')}
          />
        }
        scheduleNode={
          <SchedulePage
            store={store}
            timetable={timetable}
            onMarkAttendance={handleMarkAttendance}
            onMarkAllPeriods={handleMarkAllPeriods}
            onSubmitDay={handleSubmitDay}
            onUndoSubmitDay={handleUndoSubmitDay}
            onUpdateTimetable={handleUpdateTimetable}
          />
        }
        profileNode={
          <ProfilePage
            store={store}
            timetable={timetable}
            theme={theme}
            onToggleTheme={toggleTheme}
            bgTheme={bgTheme}
            onSetBgTheme={(next) => {
              setBgTheme(next);
              setCustomWallpaper(null);
              showToast(`Switched animated theme to ${next.charAt(0).toUpperCase() + next.slice(1)}`);
            }}
            iosGlass={iosGlass}
            onToggleIosGlass={() => {
              setIosGlass((prev) => {
                const next = !prev;
                showToast(next ? 'iOS Liquid Glass enabled' : 'iOS Liquid Glass disabled');
                return next;
              });
            }}
            customWallpaper={customWallpaper}
            adaptWallpaperColors={adaptWallpaperColors}
            onToggleAdaptWallpaperColors={() => {
              setAdaptWallpaperColors((prev) => {
                const next = !prev;
                showToast(
                  next
                    ? 'Adapting UI colors to selected wallpaper'
                    : 'Using active theme colors normally'
                );
                return next;
              });
            }}
            savedWallpapers={savedWallpapers}
            onSetWallpaper={(wp) => {
              setCustomWallpaper(wp);
              showToast(wp ? 'Wallpaper applied!' : 'Switched back to live animated waves');
            }}
            onAddSavedWallpaper={(dataUrl, label) => {
              const entry: SavedWallpaper = {
                id: `wp_${Date.now()}`,
                name: label || `Wallpaper ${savedWallpapers.length + 1}`,
                value: dataUrl,
                createdAt: new Date().toISOString(),
              };
              setSavedWallpapers((prev) => [entry, ...prev].slice(0, 8));
              setCustomWallpaper(dataUrl);
              showToast('Saved to Your Wallpapers and applied!');
            }}
            onDeleteSavedWallpaper={(id) => {
              setSavedWallpapers((prev) => {
                const target = prev.find((w) => w.id === id);
                if (target && customWallpaper === target.value) {
                  setCustomWallpaper(null);
                }
                return prev.filter((w) => w.id !== id);
              });
              showToast('Removed from Your Wallpapers');
            }}
            onUpdateProfile={handleUpdateProfile}
            onSignOut={handleSignOut}
          />
        }
      />

      <nav className="bottom-nav" aria-label="Primary navigation">
        <div className="bottom-nav-inner">
          <button
            type="button"
            className={`nav-item ${tab === 'home' ? 'active' : ''}`}
            onClick={() => selectNavTab('home')}
          >
            <Home size={19} />
            <span>Home</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'schedule' ? 'active' : ''}`}
            onClick={() => selectNavTab('schedule')}
          >
            <Calendar size={19} />
            <span>Schedule</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'profile' ? 'active' : ''}`}
            onClick={() => selectNavTab('profile')}
          >
            <User size={19} />
            <span>Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

export default App;
