import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getAccentCssVars,
  getGlassAccentTheme,
  GLASS_ACCENT_LIST,
  isValidGlassAccent,
} from './themeAccent.ts';

describe('themeAccent utilities', () => {
  it('defines all four Apple-inspired glass color accents', () => {
    const ids = GLASS_ACCENT_LIST.map((t) => t.id);
    assert.deepEqual(ids, ['indigo', 'cyan', 'emerald', 'rose']);
  });

  it('validates accent IDs and falls back safely to indigo', () => {
    assert.equal(isValidGlassAccent('cyan'), true);
    assert.equal(isValidGlassAccent('emerald'), true);
    assert.equal(isValidGlassAccent('rose'), true);
    assert.equal(isValidGlassAccent('amber'), false);
    assert.equal(getGlassAccentTheme('unknown').id, 'indigo');
    assert.equal(getGlassAccentTheme(null).id, 'indigo');
  });

  it('returns complete CSS custom property maps for every accent', () => {
    for (const theme of GLASS_ACCENT_LIST) {
      const vars = getAccentCssVars(theme.id);
      assert.ok(vars['--glass-orb-1'].startsWith('rgba('));
      assert.ok(vars['--glass-btn-gradient'].includes('linear-gradient('));
      assert.ok(vars['--glass-sparkle-gradient'].includes('linear-gradient('));
      assert.equal(vars['--glass-accent'], theme.accentHex);
    }
  });
});
