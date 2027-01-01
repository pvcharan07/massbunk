import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Calendar, Home, User } from 'lucide-react';
import { PAGER_TABS, PagerTab } from './TabPager';

export interface BottomDockHandle {
  setLiveProgress: (progress: number | null) => void;
}

interface BottomDockProps {
  activeTab: PagerTab;
  onSelectTab: (tab: PagerTab) => void;
}

const DOCK_ITEMS: Array<{ id: PagerTab; label: string; Icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'schedule', label: 'Schedule', Icon: Calendar },
  { id: 'profile', label: 'Profile', Icon: User },
];

export const BottomDock = forwardRef<BottomDockHandle, BottomDockProps>(
  ({ activeTab, onSelectTab }, ref) => {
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
      startSlotFrac: number;
      scrubbing: boolean;
      latestFraction: number;
    }>({
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      startSlotFrac: activeIdx,
      scrubbing: false,
      latestFraction: activeIdx,
    });

    const applyVisualProgress = (progress: number, liveMoving: boolean, scrubbing: boolean) => {
      const inner = innerRef.current;
      if (!inner) return;
      // Allow subtle rubber-band overscroll (-0.08..2.08) visually while clamping selection to [0..2]
      const visual = Math.min(2.08, Math.max(-0.08, progress));
      const clamped = Math.min(2, Math.max(0, progress));
      const nearbyIdx = Math.round(clamped);

      inner.style.setProperty('--dock-progress', visual.toFixed(4));
      inner.dataset.liveMoving = liveMoving ? 'true' : 'false';
      inner.dataset.scrubbing = scrubbing ? 'true' : 'false';

      for (let i = 0; i < DOCK_ITEMS.length; i++) {
        const btn = itemRefs.current[i];
        if (!btn) continue;
        const focus = Math.max(0, 1 - Math.abs(clamped - i));
        const nudgePx = scrubbing ? Math.max(-4.5, Math.min(4.5, (i - clamped) * 4)) : 0;
        btn.style.setProperty('--nav-focus', focus.toFixed(3));
        btn.style.setProperty('--nav-nudge', `${nudgePx.toFixed(2)}px`);
        btn.dataset.scrubTarget = scrubbing && nearbyIdx === i ? 'true' : 'false';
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

    // Sync gloss pill smoothly whenever activeTab settles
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

    const getDockMetrics = () => {
      const el = innerRef.current;
      if (!el) return { rectLeft: 0, colWidth: 110, step: 116 };
      const rect = el.getBoundingClientRect();
      const usableWidth = Math.max(1, rect.width - 12);
      const colWidth = (usableWidth - 12) / 3;
      const step = Math.max(1, colWidth + 6);
      return { rectLeft: rect.left, colWidth, step };
    };

    const computeSlotAtX = (clientX: number): number => {
      const { rectLeft, colWidth, step } = getDockMetrics();
      const relX = clientX - rectLeft - 6 - colWidth / 2;
      return Math.min(2, Math.max(0, Math.round(relX / step)));
    };

    const finishPointerById = (pointerId: number, cancelled = false) => {
      const ps = pointerStateRef.current;
      if (!ps.active || ps.pointerId !== pointerId) return;

      detachWindowListeners();
      const wasScrubbing = ps.scrubbing;
      // Select purely by nearest button slot where the user lifted their finger
      const nearbyIdx = Math.round(Math.min(2, Math.max(0, ps.latestFraction)));
      const targetTab = PAGER_TABS[nearbyIdx];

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
        const destIdx = cancelled ? activeIdx : nearbyIdx;
        applyVisualProgress(destIdx, false, false);
        if (!cancelled) {
          suppressClickUntilRef.current = Date.now() + 180;
          if (targetTab !== activeTab) {
            onSelectTab(targetTab);
          }
        }
      }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      detachWindowListeners();

      const startSlot = computeSlotAtX(e.clientX);
      pointerStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startSlotFrac: startSlot,
        scrubbing: false,
        latestFraction: startSlot,
      };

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
        // Start sliding dock pill immediately without holding (no page change mid-slide)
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

      const { step } = getDockMetrics();
      const rawFrac = ps.startSlotFrac + dx / step;
      // Rubber-band softly beyond edges [0, 2]
      const rubberFrac =
        rawFrac < 0
          ? rawFrac * 0.25
          : rawFrac > 2
          ? 2 + (rawFrac - 2) * 0.25
          : rawFrac;
      ps.latestFraction = Math.min(2, Math.max(0, rawFrac));
      applyVisualProgress(rubberFrac, true, true);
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
          onPointerUp={(e) => finishPointerById(e.pointerId, false)}
          onPointerCancel={(e) => finishPointerById(e.pointerId, true)}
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
