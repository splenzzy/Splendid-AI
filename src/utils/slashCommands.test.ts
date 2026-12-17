import assert from 'node:assert/strict';
import test from 'node:test';
import { CHAT_SLASH_COMMANDS, matchSlashCommandMenu } from './slashCommands.js';

test('matchSlashCommandMenu opens all commands on bare slash and filters by prefix or keyword', () => {
  const all = matchSlashCommandMenu('/');
  assert.ok(all);
  assert.equal(all.length, CHAT_SLASH_COMMANDS.length);
  assert.deepEqual(
    all.map((c) => c.command),
    ['/image', '/ccgen', '/validatecc', '/bin', '/iban']
  );

  const img = matchSlashCommandMenu('/im');
  assert.ok(img);
  assert.equal(img[0]?.command, '/image');

  const bin = matchSlashCommandMenu('/bi');
  assert.ok(bin);
  assert.equal(bin[0]?.command, '/bin');

  const alias = matchSlashCommandMenu('/ccval');
  assert.ok(alias);
  assert.equal(alias[0]?.command, '/validatecc');

  assert.deepEqual(matchSlashCommandMenu('/unknownxyz'), []);
});

test('matchSlashCommandMenu closes once user adds arguments or sends normal text', () => {
  assert.equal(matchSlashCommandMenu('hello world'), null);
  assert.equal(matchSlashCommandMenu(''), null);
  assert.equal(matchSlashCommandMenu('/bin 411111'), null);
  assert.equal(matchSlashCommandMenu('/image '), null);
});
