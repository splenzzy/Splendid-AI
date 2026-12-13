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

test('extractArtifactFromMarkdown detects React TSX components and transforms imports/exports for sandbox', () => {
  const md = [
    '```tsx',
    "import React, { useState } from 'react';",
    'export default function CounterCard() {',
    '  const [count, setCount] = useState(0);',
    '  return (',
    '    <div className="p-6 rounded-xl bg-zinc-900 text-white">',
    '      <button onClick={() => setCount(c => c + 1)}>Count: {count}</button>',
    '    </div>',
    '  );',
    '}',
    '```',
  ].join('\n');

  const artifact = extractArtifactFromMarkdown(md, 'msg_3');
  assert.ok(artifact);
  assert.equal(artifact.kind, 'react');
  assert.equal(artifact.title, 'CounterCard (React UI)');

  const doc = buildArtifactPreviewDocument(artifact);
  assert.match(doc, /text\/babel/);
  assert.match(doc, /function CounterCard\(\)/);
  assert.doesNotMatch(doc, /import React/);
  assert.match(doc, /typeof CounterCard !== 'undefined'/);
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
