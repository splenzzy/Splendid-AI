import React, { useEffect, useRef } from 'react';

export const AmbientBackground = React.memo(function AmbientBackground() {
  const orb1Ref = useRef<HTMLDivElement>(null);
  const orb2Ref = useRef<HTMLDivElement>(null);
  const orb3Ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;

    const applyParallax = () => {
      curX += (targetX - curX) * 0.14;
      curY += (targetY - curY) * 0.14;

      if (orb1Ref.current) {
        orb1Ref.current.style.transform = `translate3d(${curX * 0.8}px, ${curY * 0.8}px, 0)`;
      }
      if (orb2Ref.current) {
        orb2Ref.current.style.transform = `translate3d(${-curX * 1.1}px, ${-curY * 1.1}px, 0)`;
      }
      if (orb3Ref.current) {
        orb3Ref.current.style.transform = `translate3d(${curX * 0.6}px, ${-curY * 0.9}px, 0)`;
      }

      if (Math.abs(targetX - curX) > 0.15 || Math.abs(targetY - curY) > 0.15) {
        rafId = window.requestAnimationFrame(applyParallax);
      } else {
        rafId = 0;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      const { innerWidth, innerHeight } = window;
      if (!innerWidth || !innerHeight) return;
      targetX = (e.clientX / innerWidth - 0.5) * 30;
      targetY = (e.clientY / innerHeight - 0.5) * 30;
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyParallax);
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 contain-strict"
    >
      <div
        ref={orb1Ref}
        className="absolute -top-48 -left-44 w-[640px] h-[640px] will-change-transform"
      >
        <div
          className="ambient-orb-1 w-full h-full rounded-full"
          style={{
            background: 'radial-gradient(circle, var(--glass-orb-1) 0%, transparent 68%)',
          }}
        />
      </div>
      <div
        ref={orb2Ref}
        className="absolute top-1/4 -right-36 w-[600px] h-[600px] will-change-transform"
      >
        <div
          className="ambient-orb-2 w-full h-full rounded-full"
          style={{
            background: 'radial-gradient(circle, var(--glass-orb-2) 0%, transparent 68%)',
          }}
        />
      </div>
      <div
        ref={orb3Ref}
        className="absolute -bottom-44 left-1/4 w-[680px] h-[680px] will-change-transform"
      >
        <div
          className="ambient-orb-3 w-full h-full rounded-full"
          style={{
            background: 'radial-gradient(circle, var(--glass-orb-3) 0%, transparent 68%)',
          }}
        />
      </div>
    </div>
  );
});
