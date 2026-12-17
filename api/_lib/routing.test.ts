import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFollowUpSuggestions,
  classifyAutoRoute,
  deduplicateMemories,
  deriveChatTitle,
  detectFinancialToolIntent,
  detectPromptIntent,
  formatCustomInstructionsForPrompt,
  formatMemoriesForPrompt,
  formatPersonaForPrompt,
  getPersonaPreset,
  needsWebSearch,
  parseSlashCommand,
  PERSONA_PRESETS,
  sanitizeRefinedImagePrompt,
  shouldClassifyWebSearchWithAI,
  withAbortTimeout,
} from './routing.js';

test('needsWebSearch honors On and Off overrides', () => {
  assert.equal(needsWebSearch('hello world', 'on'), true);
  assert.equal(needsWebSearch('latest bitcoin price today', 'off'), false);
});

test('needsWebSearch detects live queries in Auto mode', () => {
  assert.equal(needsWebSearch('What is the latest Bitcoin price today?', 'auto'), true);
  assert.equal(needsWebSearch('Who won the game yesterday?', 'auto'), true);
  assert.equal(needsWebSearch('Explain binary search trees', 'auto'), false);
  assert.equal(needsWebSearch('Create a live preview of a minimalist Pomodoro timer', 'auto'), false);
});

test('shouldClassifyWebSearchWithAI filters greetings, commands, and raw code while allowing natural prompts', () => {
  assert.equal(shouldClassifyWebSearchWithAI('Who is the current CEO of Stripe?'), true);
  assert.equal(shouldClassifyWebSearchWithAI('What happened with SpaceX?'), true);
  assert.equal(shouldClassifyWebSearchWithAI('hi'), false);
  assert.equal(shouldClassifyWebSearchWithAI('Hello!'), false);
  assert.equal(shouldClassifyWebSearchWithAI('/image sunset cabin'), false);
  assert.equal(shouldClassifyWebSearchWithAI('```ts\nconst x = 1;\n```'), false);
  assert.equal(
    shouldClassifyWebSearchWithAI('Create a live preview of a minimalist Pomodoro timer'),
    false
  );
});

test('classifyAutoRoute routes attachments to Gemini 4 Flash', () => {
  const route = classifyAutoRoute('Describe this diagram', true);
  assert.equal(route.modelId, 'gemini-4-hydrogen');
  assert.equal(route.provider, 'gemini');
});

test('classifyAutoRoute routes coding and math to OpenRouter Nemotron Ultra', () => {
  const route = classifyAutoRoute('Write a TypeScript function to optimize Dijkstra algorithm', false);
  assert.equal(route.modelId, 'nvidia/nemotron-3-ultra-550b-a55b:free');
  assert.equal(route.provider, 'openrouter');
});

test('classifyAutoRoute routes everyday chat to Groq GPT-OSS 120B', () => {
  const route = classifyAutoRoute('Give me three dinner ideas for tonight', false);
  assert.equal(route.modelId, 'openai/gpt-oss-120b');
  assert.equal(route.provider, 'groq');
});

test('parseSlashCommand parses /image commands cleanly', () => {
  assert.deepEqual(parseSlashCommand('/image cybernetic owl in rain'), {
    type: 'image',
    prompt: 'cybernetic owl in rain',
  });
  assert.deepEqual(parseSlashCommand('Explain quantum entanglement'), {
    type: 'chat',
    prompt: 'Explain quantum entanglement',
  });
});

test('detectPromptIntent automatically identifies image requests vs text/code requests', () => {
  assert.deepEqual(detectPromptIntent('Generate an image of a cybernetic owl in rain'), {
    type: 'image',
    prompt: 'a cybernetic owl in rain',
  });
  assert.deepEqual(detectPromptIntent('Can you draw a cozy cabin in the mountains?'), {
    type: 'image',
    prompt: 'a cozy cabin in the mountains?',
  });
  assert.deepEqual(detectPromptIntent('Create a minimalist coffee shop logo'), {
    type: 'image',
    prompt: 'minimalist coffee shop logo',
  });
  assert.equal(detectPromptIntent('Explain how image generation models work').type, 'chat');
  assert.equal(detectPromptIntent('Create an SVG logo icon in HTML and CSS').type, 'chat');
  assert.equal(detectPromptIntent('Create a live preview of a minimalist Pomodoro timer').type, 'chat');
  assert.equal(detectPromptIntent('Build a live preview of a dashboard with icons').type, 'chat');
  assert.equal(detectPromptIntent('Generate an image description for this photo', true).type, 'chat');
});

test('deduplicateMemories removes case-insensitive duplicates and enforces bounds', () => {
  const existing = [{ content: 'I prefer TypeScript over JavaScript' }];
  const incoming = [
    { content: '  i prefer   typescript over javascript ', category: 'preference' },
    { content: 'Building a SaaS app called Splendid', category: 'project' },
  ];
  const unique = deduplicateMemories(existing, incoming);
  assert.equal(unique.length, 1);
  assert.equal(unique[0].content, 'Building a SaaS app called Splendid');
  assert.equal(unique[0].category, 'project');
});

test('formatCustomInstructionsForPrompt formats persistent rules cleanly and ignores blanks', () => {
  assert.equal(formatCustomInstructionsForPrompt('   '), '');
  const block = formatCustomInstructionsForPrompt('Always respond as a staff systems engineer using TypeScript.');
  assert.ok(block.includes('Global Custom Instructions & Persona'));
  assert.ok(block.includes('staff systems engineer using TypeScript'));
});

test('formatMemoriesForPrompt builds system block and deriveChatTitle formats titles', () => {
  const block = formatMemoriesForPrompt(['Likes dark mode', { content: 'Uses React 19' }]);
  assert.ok(block.includes('Likes dark mode'));
  assert.ok(block.includes('Uses React 19'));
  assert.equal(deriveChatTitle('/image mountain cabin at dusk'), 'Image: mountain cabin at dusk');
  assert.equal(deriveChatTitle(''), 'New Chat');
});

test('persona presets configure system prompt and Deep Researcher auto-activates search + council', () => {
  assert.equal(PERSONA_PRESETS.length, 5);
  assert.equal(formatPersonaForPrompt('general'), '');
  assert.ok(formatPersonaForPrompt('architect').includes('Web & Code Architect'));
  assert.ok(formatPersonaForPrompt('image_generation').includes('Image Generation'));
  assert.ok(formatPersonaForPrompt('image_pro').includes('Image Prompt Pro'));

  const researcher = getPersonaPreset('researcher');
  assert.equal(researcher.activatesWebSearch, true);
  assert.equal(researcher.activatesCouncil, true);
});

test('withAbortTimeout aborts slow tasks and resolves fast tasks cleanly', async () => {
  const fast = await withAbortTimeout(async () => 'ok', 200, 'FastTask');
  assert.equal(fast, 'ok');

  let aborted = false;
  await assert.rejects(
    withAbortTimeout(
      (signal: AbortSignal) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
          setTimeout(() => resolve('late'), 500);
        }),
      30,
      'SlowProvider'
    ),
    /SlowProvider timed out after 30ms/
  );
  assert.equal(aborted, true);
});

test('buildFollowUpSuggestions returns 3 tailored suggestions across response types', () => {
  const artifactFollowUps = buildFollowUpSuggestions({
    prompt: 'Build a pricing table',
    responseText: '```html\n<div>Pricing</div>\n```',
    hasArtifact: true,
  });
  assert.equal(artifactFollowUps.length, 3);

  const imageFollowUps = buildFollowUpSuggestions({
    prompt: 'cyberpunk owl',
    isImage: true,
  });
  assert.equal(imageFollowUps.length, 3);
  assert.ok(imageFollowUps.every((item) => item.length > 5 && item.length <= 80));
});

test('sanitizeRefinedImagePrompt strips labels/quotes and preserves fallback on empty values', () => {
  assert.equal(
    sanitizeRefinedImagePrompt(
      'Refined prompt: "A serene mossy forest temple at golden hour, volumetric sunbeams, 35mm lens"',
      'forest temple'
    ),
    'A serene mossy forest temple at golden hour, volumetric sunbeams, 35mm lens'
  );
  assert.equal(
    sanitizeRefinedImagePrompt('   \n  ', 'minimalist brutalist studio'),
    'minimalist brutalist studio'
  );
  assert.equal(
    sanitizeRefinedImagePrompt(null, 'cat in space'),
    'cat in space'
  );
  const longText = 'detailed lighting '.repeat(40);
  assert.ok(sanitizeRefinedImagePrompt(longText, 'fallback').length <= 500);
});

test('detectFinancialToolIntent parses slash commands and natural language requests safely', () => {
  assert.deepEqual(detectFinancialToolIntent('/ccgen 5 csv'), {
    type: 'financial_tool',
    action: 'generate',
    params: { count: 5, format: 'csv' },
    prompt: '/ccgen 5 csv',
  });
  assert.equal(detectFinancialToolIntent('/ccgen 25')?.params.count, 10);

  const val = detectFinancialToolIntent('/validatecc 4111-1111-1111-1111');
  assert.equal(val?.action, 'validate-card');
  assert.equal(val?.params.card_number, '4111111111111111');
  assert.equal(val?.missingInputHint, null);

  const bin = detectFinancialToolIntent('check bin 411111');
  assert.equal(bin?.action, 'bin');
  assert.equal(bin?.params.bin, '411111');

  const iban = detectFinancialToolIntent('validate iban GB82 WEST 1234 5698 7654 32');
  assert.equal(iban?.action, 'validate-iban');
  assert.equal(iban?.params.iban, 'GB82WEST12345698765432');

  assert.equal(detectFinancialToolIntent('generate 3 test credit cards in json')?.action, 'generate');
  assert.equal(detectFinancialToolIntent('explain how the Luhn algorithm works in TypeScript'), null);
});
