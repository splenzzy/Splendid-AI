import React from 'react';
import { X } from 'lucide-react';
import type { TagItem } from '../types';
import { getTagColorStyle } from '../utils/tags';

interface TagBadgeProps {
  tag: TagItem;
  size?: 'xs' | 'sm';
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
}

export function TagBadge({
  tag,
  size = 'xs',
  active = false,
  onClick,
  onRemove,
  className = '',
}: TagBadgeProps) {
  const palette = getTagColorStyle(tag.color);
  const paddingClass =
    size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-2 py-0.5 text-[10px]';

  const baseStyle: React.CSSProperties = {
    backgroundColor: active ? palette.borderRgba : palette.bgRgba,
    borderColor: active ? palette.dotHex : palette.borderRgba,
    color: palette.textHex,
    boxShadow: active
      ? `inset 0 1px 1px rgba(255,255,255,0.28), 0 4px 14px -2px ${palette.glowRgba}`
      : 'inset 0 1px 1px rgba(255,255,255,0.16)',
  };

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        style={baseStyle}
        className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap shrink-0 backdrop-blur-md transition-all duration-200 hover:brightness-115 ${paddingClass} ${className}`}
      >
        <span
          aria-hidden="true"
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{
            backgroundColor: palette.dotHex,
            boxShadow: `0 0 6px ${palette.dotHex}`,
          }}
        />
        <span>{tag.label}</span>
      </button>
    );
  }

  return (
    <span
      style={baseStyle}
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap shrink-0 backdrop-blur-md ${paddingClass} ${className}`}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{
          backgroundColor: palette.dotHex,
          boxShadow: `0 0 6px ${palette.dotHex}`,
        }}
      />
      <span>{tag.label}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${tag.label} tag`}
          className="ml-0.5 -mr-0.5 rounded-full p-0.5 hover:bg-white/20 text-current transition-colors"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </span>
  );
}
