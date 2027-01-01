import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Calendar, Home, User } from 'lucide-react';
import { PAGER_TABS, PagerTab } from './TabPager';

export interface BottomDockHandle {
  setLiveProgress: (progress: number | null) => void;
}

interface BottomDockProps {
  activeTab: PagerTab;
  onSelectTab: (tab: PagerTab) => void;
  /** Emits fractional index [0..2] while swiping directly across the dock bar, or null when finished. */
  onScrubProgress: (progress: number | null) => void;
}

const DOCK_ITEMS: Array<{ id: PagerTab; label: string; Icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'schedule', label: 'Schedule', Icon: Calendar },
  { id: 'profile', label: 'Profile', Icon: User },
];

export const BottomDock = forwardRef<BottomDockHandle, BottomDockProps>(
  ({ activeTab, onSelectTab, onScrubProgress }, ref) => {
    const innerRef = useRef<HTMLDivElement | null>(null);
    const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const suppressClickUntilRef = useRef<number>(0);
    const cleanupWindowListenersRef = useRef<(() => void) | null>(null);

    const activeIdx = PAGER_TABS.indexOf(activeTab);

    const pointerStateRef = useRef<{
      active: boolean;
      pointerId: number | null;
      startX: number;
      startY: number;
      startTime: number;
      scrubbing: boolean;
      latestFraction: number;
    }>({
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      startTime: 0,
      scrubbing: false,
      latestFraction: activeIdx,
    });

    const applyVisualProgress = (progress: number, liveMoving: boolean, scrubbing: boolean) => {
      const inner = innerRef.current;
      if (!inner) return;
      const clamped = Math.min(2, Math.max(0, progress));
      const hoveredIdx = Math.round(clamped);

      inner.style.setProperty('--dock-progress', clamped.toFixed(4));
      inner.dataset.liveMoving = liveMoving ? 'true' : 'false';
      inner.dataset.scrubbing = scrubbing ? 'true' : 'false';

      for (let i = 0; i < DOCK_ITEMS.length; i++) {
        const btn = itemRefs.current[i];
        if (!btn) continue;
        const focus = Math.max(0, 1 - Math.abs(clamped - i));
        const nudgePx = scrubbing ? Math.max(-5, Math.min(5, (i - clamped) * 4.5)) : 0;
        btn.style.setProperty('--nav-focus', focus.toFixed(3));
        btn.style.setProperty('--nav-nudge', `${nudgePx.toFixed(2)}px`);
        btn.dataset.scrubTarget = scrubbing && hoveredIdx === i ? 'true' : 'false';
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        setLiveProgress: (progress: number | null) => {
          if (pointerStateRef.current.scrubbing) return;
          if (progress === null) {
            applyVisualProgress(PAGER_TABS.indexOf(activeTab), false, false);
          } else {
            applyVisualProgress(progress, true, false);
          }
        },
      }),
      [activeTab]
    );

    // Sync gloss pill cleanly whenever activeTab updates
    useEffect(() => {
      if (!pointerStateRef.current.scrubbing) {
        applyVisualProgress(activeIdx, false, false);
      }
    }, [activeIdx]);

    const detachWindowListeners = () => {
      cleanupWindowListenersRef.current?.();
      cleanupWindowListenersRef.current = null;
    };

    useEffect(() => {
      return () => detachWindowListeners();
    }, []);

    const computeDockFraction = (clientX: number): number => {
      const el = innerRef.current;
      if (!el) return activeIdx;
      const rect = el.getBoundingClientRect();
      const usableWidth = Math.max(1, rect.width - 12);
      const colWidth = (usableWidth - 12) / 3;
      const relX = clientX - rect.left - 6 - colWidth / 2;
      const step = Math.max(1, colWidth + 6);
      return Math.min(2, Math.max(0, relX / step));
    };

    const finishPointerById = (pointerId: number, clientX: number | null, cancelled = false) => {
      const ps = pointerStateRef.current;
      if (!ps.active || ps.pointerId !== pointerId) return;

      detachWindowListeners();
      const wasScrubbing = ps.scrubbing;
      const elapsed = Math.max(16, Date.now() - ps.startTime);
      const finalDx = clientX !== null ? clientX - ps.startX : 0;
      const velocity = finalDx / elapsed;

      let nextIdx = Math.round(Math.min(2, Math.max(0, ps.latestFraction)));
      // Support crisp short flicks along the bottom bar
      if (wasScrubbing && Math.abs(velocity) > 0.42 && Math.abs(finalDx) > 22 && nextIdx === activeIdx) {
        if (velocity > 0 && activeIdx < 2) nextIdx = activeIdx + 1;
        else if (velocity < 0 && activeIdx > 0) nextIdx = activeIdx - 1;
      }
      const targetTab = PAGER_TABS[nextIdx];

      ps.active = false;
      ps.pointerId = null;
      ps.scrubbing = false;

      try {
        if (innerRef.current?.hasPointerCapture(pointerId)) {
          innerRef.current.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore capture release failures
      }

      if (wasScrubbing) {
        onScrubProgress(null);
        applyVisualProgress(cancelled ? activeIdx : nextIdx, false, false);
        if (!cancelled) {
          suppressClickUntilRef.current = Date.now() + 180;
          onSelectTab(targetTab);
        }
      }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      detachWindowListeners();

      const startFrac = computeDockFraction(e.clientX);
      pointerStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: Date.now(),
        scrubbing: false,
        latestFraction: startFrac,
      };

      const onWinUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerStateRef.current.pointerId) return;
        finishPointerById(ev.pointerId, ev.clientX, false);
      };
      const onWinCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerStateRef.current.pointerId) return;
        finishPointerById(ev.pointerId, ev.clientX, true);
      };
      window.addEventListener('pointerup', onWinUp);
      window.addEventListener('pointercancel', onWinCancel);
      cleanupWindowListenersRef.current = () => {
        window.removeEventListener('pointerup', onWinUp);
        window.removeEventListener('pointercancel', onWinCancel);
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const ps = pointerStateRef.current;
      if (!ps.active || ps.pointerId !== e.pointerId) return;

      const dx = e.clientX - ps.startX;
      const dy = e.clientY - ps.startY;

      if (!ps.scrubbing) {
        if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx)) {
          detachWindowListeners();
          ps.active = false;
          ps.pointerId = null;
          return;
        }
        // Instant swipe on bottom dock (no long-press delay)
        if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy)) {
          ps.scrubbing = true;
          try {
            innerRef.current?.setPointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
          try {
            navigator.vibrate?.(8);
          } catch {
            // Ignore
          }
        } else {
          return;
        }
      }

      const nextFrac = computeDockFraction(e.clientX);
      ps.latestFraction = nextFrac;
      applyVisualProgress(nextFrac, true, true);
      onScrubProgress(nextFrac);
    };

    return (
      <nav className="bottom-nav" aria-label="Primary navigation">
        <div
          ref={innerRef}
          className="bottom-nav-inner"
          data-scrubbing="false"
          data-live-moving="false"
          style={{ '--dock-progress': String(activeIdx) } as React.CSSProperties}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishPointerById(e.pointerId, e.clientX, false)}
          onPointerCancel={(e) => finishPointerById(e.pointerId, e.clientX, true)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Sliding iOS Gloss Pill */}
          <div className="nav-gloss-pill" aria-hidden="true" />

          {DOCK_ITEMS.map(({ id, label, Icon }, idx) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                className={`nav-item ${isActive ? 'active' : ''}`}
                data-scrub-target="false"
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
  }
);

BottomDock.displayName = 'BottomDock';
