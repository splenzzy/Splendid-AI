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

    const applyParallax = () => {
      rafId = 0;
      if (orb1Ref.current) {
        orb1Ref.current.style.transform = `translate3d(${targetX * 0.8}px, ${targetY * 0.8}px, 0)`;
      }
      if (orb2Ref.current) {
        orb2Ref.current.style.transform = `translate3d(${-targetX * 1.1}px, ${-targetY * 1.1}px, 0)`;
      }
      if (orb3Ref.current) {
        orb3Ref.current.style.transform = `translate3d(${targetX * 0.6}px, ${-targetY * 0.9}px, 0)`;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      const { innerWidth, innerHeight } = window;
      if (!innerWidth || !innerHeight) return;
      targetX = (e.clientX / innerWidth - 0.5) * 35;
      targetY = (e.clientY / innerHeight - 0.5) * 35;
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
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
    >
      <div
        ref={orb1Ref}
        className="absolute -top-44 -left-40 w-[560px] h-[560px] transition-transform duration-700 ease-out"
      >
        <div
          className="ambient-orb-1 w-full h-full rounded-full blur-[120px]"
          style={{ backgroundColor: 'var(--glass-orb-1)' }}
        />
      </div>
      <div
        ref={orb2Ref}
        className="absolute top-1/3 -right-32 w-[520px] h-[520px] transition-transform duration-700 ease-out"
      >
        <div
          className="ambient-orb-2 w-full h-full rounded-full blur-[120px]"
          style={{ backgroundColor: 'var(--glass-orb-2)' }}
        />
      </div>
      <div
        ref={orb3Ref}
        className="absolute -bottom-36 left-1/4 w-[620px] h-[620px] transition-transform duration-700 ease-out"
      >
        <div
          className="ambient-orb-3 w-full h-full rounded-full blur-[140px]"
          style={{ backgroundColor: 'var(--glass-orb-3)' }}
        />
      </div>
    </div>
  );
});
