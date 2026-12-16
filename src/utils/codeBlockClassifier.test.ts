import assert from 'node:assert/strict';
import test from 'node:test';
import { isPromptOrPlainTextBlock } from './codeBlockClassifier.ts';

test('isPromptOrPlainTextBlock treats explicit prompt/text/markdown tags as prompt/text', () => {
  assert.equal(isPromptOrPlainTextBlock('A minimalist brutalist studio at night', 'prompt'), true);
  assert.equal(isPromptOrPlainTextBlock('Some plain notes', 'text'), true);
  assert.equal(isPromptOrPlainTextBlock('# Title\n\nBody paragraph', 'markdown'), true);
  assert.equal(isPromptOrPlainTextBlock('Body text', 'txt'), true);
});

test('isPromptOrPlainTextBlock treats explicit programming languages as code', () => {
  assert.equal(isPromptOrPlainTextBlock('const x = 1;', 'ts'), false);
  assert.equal(isPromptOrPlainTextBlock('print("hi")', 'python'), false);
  assert.equal(isPromptOrPlainTextBlock('SELECT * FROM users;', 'sql'), false);
  assert.equal(isPromptOrPlainTextBlock('echo hello', 'bash'), false);
});

test('isPromptOrPlainTextBlock detects untagged prose prompts vs untagged source code', () => {
  assert.equal(
    isPromptOrPlainTextBlock(
      'A minimalist brutalist studio at night with warm interior tungsten light, 35mm film grain, architectural photography.',
      ''
    ),
    true
  );
  assert.equal(
    isPromptOrPlainTextBlock(
      'Nighttime view of a minimalist brutalist workspace with moody shadows --ar 16:9',
      ''
    ),
    true
  );
  assert.equal(
    isPromptOrPlainTextBlock('const limiter = (n: number) => {\n  return n * 2;\n};', ''),
    false
  );
  assert.equal(
    isPromptOrPlainTextBlock('{"name": "splendid", "version": 1}', ''),
    false
  );
});
