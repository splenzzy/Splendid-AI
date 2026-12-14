import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Plus, Tag, X } from 'lucide-react';
import type { TagColorId, TagItem } from '../types';
import {
  createTagItem,
  getTagColorStyle,
  MAX_TAG_LABEL_LENGTH,
  MAX_TAGS_PER_ITEM,
  PRESET_TAGS,
  removeTagFromList,
  TAG_COLOR_LIST,
  toggleTagOnList,
  upsertTagOnList,
} from '../utils/tags';
import { TagBadge } from './TagBadge';

interface TagPickerPopoverProps {
  tags: TagItem[];
  onChange: (nextTags: TagItem[]) => void;
  onClose: () => void;
  title?: string;
  align?: 'left' | 'right';
  placement?: 'top' | 'bottom';
  inline?: boolean;
  maxTags?: number;
}

export function TagPickerPopover({
  tags,
  onChange,
  onClose,
  title = 'Categorize & Color-Code',
  align = 'right',
  placement = 'top',
  inline = false,
  maxTags = MAX_TAGS_PER_ITEM,
}: TagPickerPopoverProps) {
  const [customLabel, setCustomLabel] = useState('');
  const [customColor, setCustomColor] = useState<TagColorId>('indigo');
  const containerRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [fixedPos, setFixedPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (inline) return;

    const updatePosition = () => {
      const anchorParent = anchorRef.current?.parentElement;
      const popover = containerRef.current;
      if (!anchorParent || !popover) return;

      const triggerRect = anchorParent.getBoundingClientRect();
      const popWidth = Math.min(288, window.innerWidth - 24);
      const popHeight = popover.offsetHeight || 340;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left =
        align === 'left' ? triggerRect.left : triggerRect.right - popWidth;
      left = Math.max(12, Math.min(left, vw - popWidth - 12));

      const spaceBelow = vh - triggerRect.bottom - 12;
      const spaceAbove = triggerRect.top - 12;
      const preferTop =
        placement === 'top'
          ? spaceAbove >= popHeight || spaceAbove > spaceBelow
          : spaceBelow < popHeight && spaceAbove > spaceBelow;

      let top = preferTop
        ? triggerRect.top - popHeight - 8
        : triggerRect.bottom + 8;
      top = Math.max(12, Math.min(top, vh - popHeight - 12));

      setFixedPos({ top, left });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [inline, align, placement, tags.length]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const computed = window.getComputedStyle(el);
      if (el.getClientRects().length === 0 || computed.visibility === 'hidden') {
        return;
      }
      const target = e.target as Node;
      const parentEl = anchorRef.current?.parentElement;
      if (!el.contains(target) && !(parentEl && parentEl.contains(target))) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const computed = window.getComputedStyle(el);
      if (el.getClientRects().length === 0 || computed.visibility === 'hidden') {
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createTagItem(customLabel, customColor);
    if (!created) return;
    onChange(upsertTagOnList(tags, created).slice(0, maxTags));
    setCustomLabel('');
  };

  const atLimit = tags.length >= maxTags;

  const containerClass = inline
    ? 'w-full mt-1.5 rounded-2xl liquid-glass-popover p-2.5 z-20 space-y-2.5 text-left'
    : 'fixed w-72 max-w-[calc(100vw-24px)] rounded-2xl liquid-glass-popover p-3 z-[70] space-y-3 text-left';

  return (
    <>
      {!inline && <span ref={anchorRef} className="hidden" aria-hidden="true" />}
      <div
        ref={containerRef}
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        style={
          !inline && fixedPos
            ? { top: `${fixedPos.top}px`, left: `${fixedPos.left}px` }
            : !inline
            ? { visibility: 'hidden', top: 0, left: 0 }
            : undefined
        }
        className={containerClass}
      >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Tag className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--glass-accent)' }} />
          <span className="text-xs font-semibold text-white truncate">{title}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tag picker"
          className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Applied Tags */}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pb-1 border-b border-white/[0.08]">
          {tags.map((t) => (
            <TagBadge
              key={t.id}
              tag={t}
              onRemove={() => onChange(removeTagFromList(tags, t.label))}
            />
          ))}
        </div>
      )}

      {/* Preset Category Pills */}
      <div className="space-y-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Category Presets
        </p>
        <div className="flex flex-wrap gap-1.5">
          {PRESET_TAGS.map((preset) => {
            const activeItem = tags.find(
              (t) => t.label.toLowerCase() === preset.label.toLowerCase()
            );
            const palette = getTagColorStyle(activeItem?.color || preset.color);
            const isSelected = Boolean(activeItem);
            return (
              <button
                key={preset.id}
                type="button"
                disabled={!isSelected && atLimit}
                aria-pressed={isSelected}
                onClick={() => {
                  onChange(toggleTagOnList(tags, preset).slice(0, maxTags));
                }}
                style={{
                  backgroundColor: isSelected ? palette.bgRgba : 'rgba(255,255,255,0.04)',
                  borderColor: isSelected ? palette.borderRgba : 'rgba(255,255,255,0.12)',
                  color: isSelected ? palette.textHex : '#e2e8f0',
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-all duration-200 hover:bg-white/[0.1] disabled:opacity-40 whitespace-nowrap"
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: palette.dotHex,
                    boxShadow: `0 0 6px ${palette.dotHex}`,
                  }}
                />
                <span>{preset.label}</span>
                {isSelected && <Check className="w-3 h-3 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Tag + Color Selector */}
      <form onSubmit={handleAddCustom} className="space-y-2 pt-1 border-t border-white/[0.08]">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Custom Tag & Color
        </p>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={customLabel}
            maxLength={MAX_TAG_LABEL_LENGTH}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="Tag name..."
            aria-label="Custom tag label"
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-xl bg-black/40 border border-white/[0.14] text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
          />
          <button
            type="submit"
            disabled={!customLabel.trim() || atLimit}
            aria-label="Add custom tag"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl liquid-drop-btn disabled:opacity-40 text-xs font-medium text-white shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">Color:</span>
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Tag color">
            {TAG_COLOR_LIST.map((swatch) => {
              const selected = customColor === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`${swatch.label} tag color`}
                  onClick={() => setCustomColor(swatch.id)}
                  className={`w-5 h-5 rounded-full border transition-all duration-200 flex items-center justify-center ${
                    selected
                      ? 'border-white scale-110'
                      : 'border-white/25 hover:scale-105 opacity-80 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: swatch.dotHex,
                    boxShadow: selected ? `0 0 10px ${swatch.dotHex}` : 'none',
                  }}
                >
                  {selected && <Check className="w-3 h-3 text-slate-950 stroke-[3]" />}
                </button>
              );
            })}
          </div>
        </div>

        {atLimit && (
          <p className="text-[10px] text-amber-300">
            Maximum {maxTags} tags reached on this item.
          </p>
        )}
      </form>
      </div>
    </>
  );
}
