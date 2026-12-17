import React from 'react';
import { joinUrlPrefix } from '../utils/urlPrefix';

export const APP_LOGO_SRC = joinUrlPrefix(
  import.meta.env.BASE_URL || '/',
  'assets/aistudio/Screenshot_20261213-072310_Chrome_a0ff810f.png'
);

interface AppLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'hero';
  rounded?: 'lg' | 'xl' | '2xl' | 'full';
  animateLook?: boolean;
  pulse?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppLogoProps['size']>, string> = {
  xs: 'w-5 h-5',
  sm: 'w-7 h-7',
  md: 'w-9 h-9',
  hero: 'w-16 h-16 sm:w-20 sm:h-20',
};

const ROUNDED_CLASSES: Record<NonNullable<AppLogoProps['rounded']>, string> = {
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  full: 'rounded-full',
};

export function AppLogo({
  size = 'sm',
  rounded = 'xl',
  animateLook = false,
  pulse = false,
  className = '',
}: AppLogoProps) {
  const sizeClass = SIZE_CLASSES[size];
  const roundedClass = ROUNDED_CLASSES[rounded];

  if (size === 'hero') {
    return (
      <div
        className={`relative inline-flex items-center justify-center ${className}`}
        data-welcome-logo-animating={animateLook ? 'true' : 'false'}
        style={{ perspective: '720px' }}
      >
        {/* Subtle Radial Violet / Cyan Ambient Aura */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-12 rounded-full blur-3xl transition-opacity duration-500 ${
            animateLook ? 'welcome-logo-halo opacity-85' : 'opacity-65'
          }`}
          style={{
            background:
              'radial-gradient(circle, rgba(139, 92, 246, 0.34) 0%, rgba(34, 211, 238, 0.24) 45%, transparent 72%)',
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-3 rounded-3xl blur-xl opacity-55"
          style={{ background: 'var(--glass-sparkle-gradient)' }}
        />

        {/* Animated 3D Head-Turn Container */}
        <div
          className={`relative ${sizeClass} ${roundedClass} overflow-hidden border border-white/25 border-t-white/50 bg-white/[0.06] backdrop-blur-xl shadow-[inset_0_1px_1.5px_rgba(255,255,255,0.42),0_18px_42px_rgba(0,0,0,0.62)] ${
            animateLook ? 'welcome-logo-look-3d' : ''
          }`}
        >
          <img
            src={APP_LOGO_SRC}
            alt="SPLENDID AI logo"
            draggable={false}
            className="w-full h-full object-cover scale-[1.08] select-none pointer-events-none"
          />

          {/* Subtle Specular Visor Sheen */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/20 to-transparent ${
              animateLook ? 'welcome-logo-sheen' : 'opacity-0'
            }`}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 top-0.5 h-3 rounded-full bg-gradient-to-b from-white/35 to-transparent"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 inline-flex items-center justify-center ${className}`}
    >
      {pulse && (
        <span
          aria-hidden="true"
          className="absolute -inset-0.5 rounded-full blur-md opacity-70 animate-pulse"
          style={{ background: 'var(--glass-sparkle-gradient)' }}
        />
      )}
      <div
        className={`relative ${sizeClass} ${roundedClass} overflow-hidden border border-white/20 border-t-white/40 bg-[#11182a] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_6px_18px_rgba(0,0,0,0.45)] ${
          pulse ? 'animate-pulse' : ''
        }`}
      >
        <img
          src={APP_LOGO_SRC}
          alt="SPLENDID AI"
          draggable={false}
          className="w-full h-full object-cover scale-[1.1] select-none pointer-events-none"
        />
      </div>
    </div>
  );
}
