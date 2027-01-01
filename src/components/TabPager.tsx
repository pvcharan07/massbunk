import React, { useLayoutEffect, useRef } from 'react';

export type PagerTab = 'home' | 'schedule' | 'profile';

const TAB_ORDER: PagerTab[] = ['home', 'schedule', 'profile'];

interface TabPagerProps {
  activeTab: PagerTab;
  onChangeTab: (tab: PagerTab) => void;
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

export const TabPager: React.FC<TabPagerProps> = ({
  activeTab,
  onChangeTab,
  homeNode,
  scheduleNode,
  profileNode,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const prevIdxRef = useRef<number>(TAB_ORDER.indexOf(activeTab));
  const releaseOffsetRef = useRef<number>(0);
  const activeAnimRef = useRef<Animation | null>(null);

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

  const activeIdx = TAB_ORDER.indexOf(activeTab);

  // FLIP slide animation between tabs without leaving a lingering GPU transform when settled
  useLayoutEffect(() => {
    const prevIdx = prevIdxRef.current;
    prevIdxRef.current = activeIdx;
    const track = trackRef.current;
    const viewport = viewportRef.current;
    const releaseDx = releaseOffsetRef.current;
    releaseOffsetRef.current = 0;

    if (!track || !viewport || prevIdx === activeIdx) return;

    activeAnimRef.current?.cancel();
    activeAnimRef.current = null;

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const width = viewport.clientWidth || window.innerWidth || 390;
    const startOffsetPx = (prevIdx - activeIdx) * width + releaseDx;

    const anim = track.animate(
      [
        { transform: `translate3d(${startOffsetPx}px, 0, 0)` },
        { transform: 'translate3d(0px, 0, 0)' },
      ],
      {
        duration: 260,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }
    );
    activeAnimRef.current = anim;
    anim.onfinish = () => {
      if (activeAnimRef.current === anim) {
        activeAnimRef.current = null;
      }
    };
  }, [activeIdx]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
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
      if (Math.abs(dy) >= Math.abs(dx) * 0.9) {
        g.lock = 'vertical';
        g.active = false;
        return;
      }
      g.lock = 'horizontal';
      activeAnimRef.current?.cancel();
      activeAnimRef.current = null;
    }

    if (g.lock === 'horizontal' && trackRef.current) {
      // Soft edge resistance when swiping past Home (left) or Profile (right)
      let clampedDx = dx;
      if ((activeIdx === 0 && dx > 0) || (activeIdx === TAB_ORDER.length - 1 && dx < 0)) {
        clampedDx = dx * 0.25;
      }
      g.lastDx = clampedDx;
      trackRef.current.style.transform = `translate3d(${clampedDx}px, 0, 0)`;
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

    const track = trackRef.current;
    const viewport = viewportRef.current;
    if (!track || !wasHorizontal) return;

    track.style.transform = '';

    const width = viewport?.clientWidth || window.innerWidth || 390;
    const velocity = dx / elapsed; // px per ms
    const passedDistance = Math.abs(dx) > Math.min(88, width * 0.23);
    const passedVelocity = Math.abs(velocity) > 0.36 && Math.abs(dx) > 22;

    let nextIdx = activeIdx;
    if (passedDistance || passedVelocity) {
      if (dx < 0 && activeIdx < TAB_ORDER.length - 1) nextIdx = activeIdx + 1;
      else if (dx > 0 && activeIdx > 0) nextIdx = activeIdx - 1;
    }

    if (nextIdx !== activeIdx) {
      releaseOffsetRef.current = dx;
      onChangeTab(TAB_ORDER[nextIdx]);
    } else if (Math.abs(dx) > 2 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      activeAnimRef.current?.cancel();
      activeAnimRef.current = track.animate(
        [
          { transform: `translate3d(${dx}px, 0, 0)` },
          { transform: 'translate3d(0px, 0, 0)' },
        ],
        { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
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
        style={{ marginLeft: `-${activeIdx * 100}%` }}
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
};
