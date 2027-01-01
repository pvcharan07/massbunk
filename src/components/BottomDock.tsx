import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Home, User } from 'lucide-react';
import { PAGER_TABS, PagerTab } from './TabPager';

interface BottomDockProps {
  activeTab: PagerTab;
  /** Live fractional index [0..2] when swiping pages above, or null when settled. */
  pageLiveProgress: number | null;
  onSelectTab: (tab: PagerTab) => void;
  /** Emits fractional index [0..2] during long-press dock scrubbing so pages follow smoothly. */
  onScrubProgress: (progress: number | null) => void;
}

const LONG_PRESS_MS = 450;

const DOCK_ITEMS: Array<{ id: PagerTab; label: string; Icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'schedule', label: 'Schedule', Icon: Calendar },
  { id: 'profile', label: 'Profile', Icon: User },
];

export const BottomDock: React.FC<BottomDockProps> = ({
  activeTab,
  pageLiveProgress,
  onSelectTab,
  onScrubProgress,
}) => {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const [isPressing, setIsPressing] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubFraction, setScrubFraction] = useState<number | null>(null);

  const pointerStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    scrubbing: boolean;
    latestFraction: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    scrubbing: false,
    latestFraction: PAGER_TABS.indexOf(activeTab),
  });

  const activeIdx = PAGER_TABS.indexOf(activeTab);
  const displayProgress =
    isScrubbing && scrubFraction !== null
      ? scrubFraction
      : pageLiveProgress !== null
      ? pageLiveProgress
      : activeIdx;
  const hoveredIdx = Math.round(Math.min(2, Math.max(0, displayProgress)));

  const computeDockFraction = (clientX: number): number => {
    const el = innerRef.current;
    if (!el) return activeIdx;
    const rect = el.getBoundingClientRect();
    const usableWidth = Math.max(1, rect.width - 12);
    const colWidth = (usableWidth - 12) / 3;
    // Map center of slot 0 -> 0.0, slot 1 -> 1.0, slot 2 -> 2.0
    const relX = clientX - rect.left - 6 - colWidth / 2;
    const step = Math.max(1, colWidth + 6);
    return Math.min(2, Math.max(0, relX / step));
  };

  const clearLongPressTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const enterScrubMode = (initialFrac: number) => {
    pointerStateRef.current.scrubbing = true;
    pointerStateRef.current.latestFraction = initialFrac;
    const pid = pointerStateRef.current.pointerId;
    if (pid !== null) {
      try {
        innerRef.current?.setPointerCapture(pid);
      } catch {
        // Ignore capture failures
      }
    }
    setIsScrubbing(true);
    setScrubFraction(initialFrac);
    onScrubProgress(initialFrac);
    try {
      navigator.vibrate?.(12);
    } catch {
      // Ignore vibration errors on unsupported browsers
    }
  };

  const cleanupWindowListenersRef = useRef<(() => void) | null>(null);

  const detachWindowListeners = () => {
    cleanupWindowListenersRef.current?.();
    cleanupWindowListenersRef.current = null;
  };

  useEffect(() => {
    return () => {
      clearLongPressTimer();
      detachWindowListeners();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearLongPressTimer();
    detachWindowListeners();

    const startFrac = computeDockFraction(e.clientX);
    pointerStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrubbing: false,
      latestFraction: startFrac,
    };
    setIsPressing(true);

    // Track pointerup/cancel at window level until scrub mode engages so quick
    // taps on child <button> elements never lose their native click target.
    const onWinUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerStateRef.current.pointerId) return;
      finishPointerById(ev.pointerId, false);
    };
    const onWinCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerStateRef.current.pointerId) return;
      finishPointerById(ev.pointerId, true);
    };
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinCancel);
    cleanupWindowListenersRef.current = () => {
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinCancel);
    };

    timerRef.current = window.setTimeout(() => {
      if (pointerStateRef.current.active && !pointerStateRef.current.scrubbing) {
        enterScrubMode(pointerStateRef.current.latestFraction);
      }
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ps = pointerStateRef.current;
    if (!ps.active || ps.pointerId !== e.pointerId) return;

    const dx = e.clientX - ps.startX;
    const dy = e.clientY - ps.startY;

    if (!ps.scrubbing) {
      // Cancel long press only if the user drags far vertically away from the dock
      if (Math.abs(dy) > 34) {
        clearLongPressTimer();
        detachWindowListeners();
        setIsPressing(false);
        ps.active = false;
        return;
      }
      ps.latestFraction = computeDockFraction(e.clientX);
      if (Math.abs(dx) > 14 && timerRef.current !== null) {
        ps.latestFraction = computeDockFraction(e.clientX);
      }
      return;
    }

    const nextFrac = computeDockFraction(e.clientX);
    ps.latestFraction = nextFrac;
    setScrubFraction(nextFrac);
    onScrubProgress(nextFrac);
  };

  const finishPointerById = (pointerId: number, cancelled = false) => {
    const ps = pointerStateRef.current;
    if (!ps.active || ps.pointerId !== pointerId) return;

    clearLongPressTimer();
    detachWindowListeners();
    const wasScrubbing = ps.scrubbing;
    const targetTab = PAGER_TABS[Math.round(Math.min(2, Math.max(0, ps.latestFraction)))];

    ps.active = false;
    ps.pointerId = null;
    ps.scrubbing = false;
    setIsPressing(false);
    setIsScrubbing(false);
    setScrubFraction(null);
    onScrubProgress(null);

    try {
      if (innerRef.current?.hasPointerCapture(pointerId)) {
        innerRef.current.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore
    }

    if (wasScrubbing && !cancelled) {
      suppressClickUntilRef.current = Date.now() + 180;
      onSelectTab(targetTab);
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    finishPointerById(e.pointerId, cancelled);
  };

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      <div
        ref={innerRef}
        className="bottom-nav-inner"
        data-pressing={isPressing && !isScrubbing ? 'true' : 'false'}
        data-scrubbing={isScrubbing ? 'true' : 'false'}
        data-live-moving={isScrubbing || pageLiveProgress !== null ? 'true' : 'false'}
        style={{ '--dock-progress': String(displayProgress) } as React.CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Sliding iOS Gloss Pill */}
        <div className="nav-gloss-pill" aria-hidden="true" />

        {DOCK_ITEMS.map(({ id, label, Icon }, idx) => {
          const proximity = Math.max(0, 1 - Math.abs(displayProgress - idx));
          // Gently part neighboring buttons outward while sliding the iOS gloss lens
          const nudgePx = isScrubbing ? Math.max(-5, Math.min(5, (idx - displayProgress) * 4.5)) : 0;
          const isActive = activeTab === id;
          const isHoverTarget = isScrubbing && hoveredIdx === idx;
          return (
            <button
              key={id}
              type="button"
              className={`nav-item ${isActive ? 'active' : ''}`}
              data-scrub-target={isHoverTarget ? 'true' : 'false'}
              style={
                {
                  '--nav-focus': proximity.toFixed(3),
                  '--nav-nudge': `${nudgePx.toFixed(2)}px`,
                } as React.CSSProperties
              }
              onClick={() => {
                if (Date.now() < suppressClickUntilRef.current) return;
                onSelectTab(id);
              }}
            >
              <Icon size={19} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
