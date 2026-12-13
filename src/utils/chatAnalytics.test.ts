import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateTokens,
  formatTokenCount,
  formatLatency,
  computeChatAnalytics,
} from './chatAnalytics';
import type { ChatThread } from '../types';

test('estimateTokens calculates realistic token counts (~4 chars per token)', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('test'), 1);
  assert.equal(estimateTokens('12345678'), 2);
  assert.equal(estimateTokens('This is a simple sample prompt for testing token estimation.'), 15);
});

test('formatTokenCount formats units accurately', () => {
  assert.equal(formatTokenCount(350), '350');
  assert.equal(formatTokenCount(1500), '1.5k');
  assert.equal(formatTokenCount(25400), '25.4k');
  assert.equal(formatTokenCount(2500000), '2.5M');
});

test('formatLatency formats milliseconds and seconds cleanly', () => {
  assert.equal(formatLatency(0), '0ms');
  assert.equal(formatLatency(420), '420ms');
  assert.equal(formatLatency(1520), '1.52s');
});

test('computeChatAnalytics aggregates message counts, tokens, and model/provider latencies', () => {
  const mockChats: ChatThread[] = [
    {
      id: 'chat_1',
      userId: 'user_1',
      title: 'First Chat',
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'Hello, what is TypeScript?',
          createdAt: 1000,
        },
        {
          id: 'm2',
          role: 'assistant',
          content: 'TypeScript is a strongly typed programming language that builds on JavaScript.',
          createdAt: 1100,
          modelId: 'gemini-4-hydrogen',
          modelLabel: 'Gemini 4 Flash',
          provider: 'gemini',
          latencyMs: 650,
        },
      ],
    },
    {
      id: 'chat_2',
      userId: 'user_1',
      title: 'Second Chat',
      createdAt: 3000,
      updatedAt: 4000,
      messages: [
        {
          id: 'm3',
          role: 'user',
          content: 'Write a quick function',
          createdAt: 3000,
        },
        {
          id: 'm4',
          role: 'assistant',
          content: 'Here is the function...',
          createdAt: 3100,
          modelId: 'openai/gpt-oss-120b',
          modelLabel: 'Groq GPT-OSS 120B',
          provider: 'groq',
          latencyMs: 220,
          councilDrafts: [
            {
              modelId: 'gemini-4-hydrogen',
              modelLabel: 'Gemini 4 Flash',
              provider: 'gemini',
              text: 'Draft 1',
              latencyMs: 450,
              status: 'fulfilled',
            },
            {
              modelId: 'nvidia/nemotron-3-ultra-550b-a55b:free',
              modelLabel: 'OpenRouter Nemotron Ultra',
              provider: 'openrouter',
              text: 'Draft 2',
              latencyMs: 1200,
              status: 'fulfilled',
            },
          ],
        },
      ],
    },
  ];

  const analytics = computeChatAnalytics(mockChats);

  assert.equal(analytics.totalChats, 2);
  assert.equal(analytics.totalMessages, 4);
  assert.equal(analytics.userMessages, 2);
  assert.equal(analytics.assistantMessages, 2);
  assert.ok(analytics.estimatedTokens > 0);
  assert.ok(analytics.totalCharacters > 0);

  // Model statistics
  assert.ok(analytics.modelStats.length >= 2);
  const geminiStat = analytics.modelStats.find((m) => m.modelId === 'gemini-4-hydrogen');
  assert.ok(geminiStat);
  assert.equal(geminiStat.count, 2); // 650ms + 450ms from draft
  assert.equal(geminiStat.avgLatencyMs, 550);

  // Provider statistics
  assert.ok(analytics.providerStats.length >= 3);
  const groqProv = analytics.providerStats.find((p) => p.provider === 'groq');
  assert.ok(groqProv);
  assert.equal(groqProv.avgLatencyMs, 220);

  // Fastest provider
  assert.equal(analytics.fastestProvider?.provider, 'groq');
});
