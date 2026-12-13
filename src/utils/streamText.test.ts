import test from 'node:test';
import assert from 'node:assert/strict';
import { buildThinkingSteps, getNextStreamIndex } from './streamText';

test('buildThinkingSteps includes live web search and auto-routed model label', () => {
  const steps = buildThinkingSteps({
    intelligenceMode: 'auto',
    selectedModel: 'gemini-4-hydrogen',
    prompt: 'What is the latest Bitcoin price today?',
    hasAttachments: false,
  });

  assert.equal(steps[0], 'Searching live web...');
  assert.match(steps[1], /Routing to Groq GPT-OSS 120B/);
  assert.equal(steps[2], 'Synthesizing...');
});

test('buildThinkingSteps detects council and manual model routing', () => {
  const council = buildThinkingSteps({
    intelligenceMode: 'council',
    selectedModel: 'gemini-4-hydrogen',
    prompt: 'Compare architectures',
    hasAttachments: false,
  });
  assert.equal(council[0], 'Routing to multi-model council...');

  const manual = buildThinkingSteps({
    intelligenceMode: 'manual',
    selectedModel: 'openai/gpt-oss-120b',
    prompt: 'Hello',
    hasAttachments: false,
  });
  assert.equal(manual[0], 'Routing to Groq GPT-OSS 120B...');
});

test('getNextStreamIndex advances cleanly word-by-word without overshooting', () => {
  const sample = 'Hello sleek world today';
  const i1 = getNextStreamIndex(0, sample);
  assert.equal(sample.slice(0, i1), 'Hello');
  const i2 = getNextStreamIndex(i1, sample);
  assert.equal(sample.slice(0, i2), 'Hello sleek');
  const i3 = getNextStreamIndex(i2, sample);
  assert.equal(sample.slice(0, i3), 'Hello sleek world');
  const i4 = getNextStreamIndex(i3, sample);
  assert.equal(sample.slice(0, i4), 'Hello sleek world today');
  assert.equal(getNextStreamIndex(i4, sample), sample.length);
});
