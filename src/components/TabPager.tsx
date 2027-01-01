import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';

export type PagerTab = 'home' | 'schedule' | 'profile';

export const PAGER_TABS: PagerTab[] = ['home', 'schedule', 'profile'];

export interface TabPagerHandle {
  setExternalProgress: (progress: number | null) => void;
}

interface TabPagerProps {
  activeTab: PagerTab;
  onChangeTab: (tab: PagerTab) => void;
  /** Imperative live touch swipe progress [0..2] so BottomDock glides in lockstep without re-renders. */
  onLiveProgress?: (progress: number | null) => void;
  homeNode: React.ReactNode;
  scheduleNode: React.ReactNode;
  profileNode: React.ReactNode;
}

function hasHorizontalScrollAncestor(target: EventTarget | null, stopAt: HTMLElement | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== stopAt) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.hasAttribute('data-no-tab-swipe')) {
      return true;
    }
    if (el.scrollWidth > el.clientWidth + 4) {
      const style = window.getComputedStyle(el);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

export const TabPager = forwardRef<TabPagerHandle, TabPagerProps>(
  ({ activeTab, onChangeTab, onLiveProgress, homeNode, scheduleNode, profileNode }, ref) => {
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const trackRef = useRef<HTMLDivElement | null>(null);
    const widthRef = useRef<number>(typeof window !== 'undefined' ? window.innerWidth : 390);
    const prevIdxRef = useRef<number>(PAGER_TABS.indexOf(activeTab));
    const externalScrubRef = useRef<number | null>(null);
    const settleTimerRef = useRef<number | null>(null);

    const gestureRef = useRef<{
      active: boolean;
      startX: number;
      startY: number;
      startTime: number;
      lastDx: number;
      lock: 'horizontal' | 'vertical' | null;
    }>({
      active: false,
      startX: 0,
      startY: 0,
      startTime: 0,
      lastDx: 0,
      lock: null,
    });

    const activeIdx = PAGER_TABS.indexOf(activeTab);

    const clearSettleTimer = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };

    const applyTrackTransform = (xPx: number, animate: boolean) => {
      const track = trackRef.current;
      if (!track) return;
      clearSettleTimer();
      track.dataset.animating = animate ? 'true' : 'false';
      track.style.transition = animate
        ? 'transform 330ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none';
      track.style.transform = `translate3d(${Math.round(xPx)}px, 0, 0)`;

      if (animate) {
        settleTimerRef.current = window.setTimeout(() => {
          if (trackRef.current && externalScrubRef.current === null && !gestureRef.current.active) {
            trackRef.current.dataset.animating = 'false';
          }
        }, 360);
      }
    };

    useImperativeHandle(ref, () => ({
      setExternalProgress: (progress: number | null) => {
        externalScrubRef.current = progress;
        const track = trackRef.current;
        if (!track) return;
        const w = Math.round(viewportRef.current?.clientWidth || widthRef.current || 390);
        if (progress === null) return;
        clearSettleTimer();
        track.dataset.animating = 'true';
        track.style.transition = 'none';
        track.style.transform = `translate3d(${Math.round(-progress * w)}px, 0, 0)`;
      },
    }));

    // Track exact integer viewport width so settled tabs always lock onto whole pixels
    useEffect(() => {
      const vp = viewportRef.current;
      if (!vp) return;
      const syncWidth = () => {
        const w = Math.round(vp.clientWidth || window.innerWidth || 390);
        widthRef.current = w;
        if (externalScrubRef.current === null && !gestureRef.current.active) {
          applyTrackTransform(-activeIdx * w, false);
        }
      };
      syncWidth();
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncWidth) : null;
      ro?.observe(vp);
      window.addEventListener('resize', syncWidth);
      return () => {
        clearSettleTimer();
        ro?.disconnect();
        window.removeEventListener('resize', syncWidth);
      };
    }, [activeIdx]);

    // Smoothly slide between linked pages whenever activeTab changes
    useLayoutEffect(() => {
      const w = Math.round(viewportRef.current?.clientWidth || widthRef.current || 390);
      widthRef.current = w;
      const prevIdx = prevIdxRef.current;
      prevIdxRef.current = activeIdx;
      externalScrubRef.current = null;

      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const shouldAnimate = prevIdx !== activeIdx && !reduceMotion;
      applyTrackTransform(-activeIdx * w, shouldAnimate);
    }, [activeIdx]);

    const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length !== 1 || externalScrubRef.current !== null) return;
      if (hasHorizontalScrollAncestor(e.target, viewportRef.current)) return;

      const touch = e.touches[0];
      gestureRef.current = {
        active: true,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        lastDx: 0,
        lock: null,
      };
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
      const g = gestureRef.current;
      if (!g.active || e.touches.length !== 1) return;

      const touch = e.touches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;

      if (!g.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx) * 0.95) {
          g.lock = 'vertical';
          g.active = false;
          return;
        }
        g.lock = 'horizontal';
        if (trackRef.current) trackRef.current.dataset.animating = 'true';
      }

      if (g.lock === 'horizontal') {
        const w = Math.round(viewportRef.current?.clientWidth || widthRef.current || 390);
        let clampedDx = dx;
        if ((activeIdx === 0 && dx > 0) || (activeIdx === PAGER_TABS.length - 1 && dx < 0)) {
          clampedDx = dx * 0.22;
        }
        g.lastDx = clampedDx;
        applyTrackTransform(-activeIdx * w + clampedDx, false);
        if (trackRef.current) trackRef.current.dataset.animating = 'true';

        const liveProg = Math.min(2, Math.max(0, activeIdx - clampedDx / Math.max(1, w)));
        onLiveProgress?.(liveProg);
      }
    };

    const finishGesture = () => {
      const g = gestureRef.current;
      if (!g.active && g.lock !== 'horizontal') return;
      const wasHorizontal = g.lock === 'horizontal';
      const dx = g.lastDx;
      const elapsed = Math.max(16, Date.now() - g.startTime);
      g.active = false;
      g.lock = null;
      g.lastDx = 0;

      onLiveProgress?.(null);
      if (!wasHorizontal) return;

      const w = Math.round(viewportRef.current?.clientWidth || widthRef.current || 390);
      const velocity = dx / elapsed;
      const passedDistance = Math.abs(dx) > Math.min(80, w * 0.22);
      const passedVelocity = Math.abs(velocity) > 0.32 && Math.abs(dx) > 20;

      let nextIdx = activeIdx;
      if (passedDistance || passedVelocity) {
        if (dx < 0 && activeIdx < PAGER_TABS.length - 1) nextIdx = activeIdx + 1;
        else if (dx > 0 && activeIdx > 0) nextIdx = activeIdx - 1;
      }

      if (nextIdx !== activeIdx) {
        onChangeTab(PAGER_TABS[nextIdx]);
      } else {
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        applyTrackTransform(-activeIdx * w, !reduceMotion);
      }
    };

    return (
      <main
        ref={viewportRef}
        className="tab-pager-viewport"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishGesture}
        onTouchCancel={finishGesture}
      >
        <div
          ref={trackRef}
          className="tab-pager-track"
          data-animating="false"
          onTransitionEnd={(e) => {
            if (e.target === trackRef.current && e.propertyName === 'transform') {
              clearSettleTimer();
              if (externalScrubRef.current === null && !gestureRef.current.active && trackRef.current) {
                trackRef.current.dataset.animating = 'false';
              }
            }
          }}
        >
          <section
            className="tab-pane"
            aria-hidden={activeTab !== 'home'}
            data-tab-pane="home"
          >
            {homeNode}
          </section>
          <section
            className="tab-pane"
            aria-hidden={activeTab !== 'schedule'}
            data-tab-pane="schedule"
          >
            {scheduleNode}
          </section>
          <section
            className="tab-pane"
            aria-hidden={activeTab !== 'profile'}
            data-tab-pane="profile"
          >
            {profileNode}
          </section>
        </div>
      </main>
    );
  }
);

TabPager.displayName = 'TabPager';
