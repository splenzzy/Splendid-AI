import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtifactPreviewDocument,
  extractArtifactFromMarkdown,
  getArtifactDownloadFilename,
} from './artifacts';

test('extractArtifactFromMarkdown detects complete HTML documents', () => {
  const md = [
    'Here is a clean card:',
    '```html',
    '<!doctype html>',
    '<html><head><title>Solar Tracker</title></head><body><main><h1>Hello</h1></main></body></html>',
    '```',
  ].join('\n');

  const artifact = extractArtifactFromMarkdown(md, 'msg_1');
  assert.ok(artifact);
  assert.equal(artifact.kind, 'html');
  assert.equal(artifact.title, 'Solar Tracker');
  assert.equal(getArtifactDownloadFilename(artifact), 'splendid-solar-tracker.html');
});

test('extractArtifactFromMarkdown detects HTML UI fragments and builds standalone wrapper', () => {
  const md = [
    '```html',
    '<section class="p-6 bg-zinc-900 rounded-xl"><h2>Stats</h2><div><p>99.9% uptime</p></div></section>',
    '```',
  ].join('\n');

  const artifact = extractArtifactFromMarkdown(md, 'msg_2');
  assert.ok(artifact);
  assert.equal(artifact.kind, 'html');
  const doc = buildArtifactPreviewDocument(artifact);
  assert.match(doc, /^<!doctype html>/i);
  assert.match(doc, /99\.9% uptime/);
});

test('extractArtifactFromMarkdown detects React TSX components and binds Lucide and Motion shims', () => {
  const md = [
    '```tsx',
    "import React, { useState } from 'react';",
    "import { Play, RotateCcw as ResetIcon } from 'lucide-react';",
    "import { motion, AnimatePresence } from 'framer-motion';",
    'export default function CounterCard() {',
    '  const [count, setCount] = useState(0);',
    '  return (',
    '    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-6 rounded-xl bg-zinc-900 text-white">',
    '      <AnimatePresence>',
    '        <button onClick={() => setCount(c => c + 1)}><Play size={14} /> Count: {count} <ResetIcon size={14} /></button>',
    '      </AnimatePresence>',
    '    </motion.div>',
    '  );',
    '}',
    '```',
  ].join('\n');

  const artifact = extractArtifactFromMarkdown(md, 'msg_3');
  assert.ok(artifact);
  assert.equal(artifact.kind, 'react');
  assert.equal(artifact.title, 'CounterCard (React UI)');

  const doc = buildArtifactPreviewDocument(artifact);
  assert.match(doc, /@babel\/standalone@7\.26\.10/);
  assert.match(doc, /runtime:\s*'classic'/);
  assert.match(doc, /window\.Babel\.transform/);
  assert.match(doc, /__ArtifactErrorBoundary/);
  assert.match(doc, /const Play = __LucideFallback;/);
  assert.match(doc, /const ResetIcon = __LucideFallback;/);
  assert.match(doc, /const motion = __MotionProxy;/);
  assert.match(doc, /const AnimatePresence = __AnimatePresence;/);
  assert.match(doc, /function CounterCard\(\)/);
  assert.doesNotMatch(doc, /import React/);
  assert.match(doc, /typeof CounterCard !== 'undefined'/);
});

test('extractArtifactFromMarkdown merges companion CSS and JS blocks into HTML live preview', () => {
  const md = [
    '```html',
    '<div class="counter-box"><button id="btn">Tap</button></div>',
    '```',
    '```css',
    '.counter-box { padding: 20px; }',
    '```',
    '```js',
    'document.getElementById("btn").addEventListener("click", () => {});',
    '```',
  ].join('\n');

  const artifact = extractArtifactFromMarkdown(md, 'msg_split');
  assert.ok(artifact);
  assert.equal(artifact.kind, 'html');
  assert.match(artifact.code, /<style>[\s\S]*\.counter-box/);
  assert.match(artifact.code, /<script>[\s\S]*addEventListener/);
});

test('extractArtifactFromMarkdown detects standalone SVG fenced blocks', () => {
  const md = [
    '```svg',
    '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="40" fill="#6366f1" /></svg>',
    '```',
  ].join('\n');

  const artifact = extractArtifactFromMarkdown(md, 'msg_svg');
  assert.ok(artifact);
  assert.equal(artifact.kind, 'html');
  assert.equal(artifact.title, 'Interactive SVG Graphic');
});

test('extractArtifactFromMarkdown ignores non-UI TypeScript functions and JSON snippets', () => {
  const md = [
    '```ts',
    'export function add(a: number, b: number): number {',
    '  return a + b;',
    '}',
    '```',
    '',
    '```json',
    '{ "ok": true, "items": [1, 2, 3] }',
    '```',
  ].join('\n');

  assert.equal(extractArtifactFromMarkdown(md, 'msg_4'), null);
});
