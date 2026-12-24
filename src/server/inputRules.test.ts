import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanName, cleanText, isCalendarDay, isEmail, isName, isPhone, MAX, toNumber } from '../lib/inputRules.js';

test('Telugu keeps its vowel signs and both joiners', () => {
  for (const text of ['శ్రీనివాస్ రావు', 'హ్యాపీ బర్త్\u200Cడే', 'క్\u200Dష', 'వెంకట్\u200C రావు', 'లక్ష్మి', '12-3 చర్చి వీధి']) {
    assert.equal(cleanText(text), text);
  }
  for (const name of ['శ్రీనివాస్ రావు', 'వెంకట్\u200C రావు', 'లక్ష్మి']) assert.ok(isName(cleanName(name)), name);
});

test('joiners that join nothing, and everything else that cannot be seen, are removed', () => {
  assert.equal(cleanText('Ra\u200Dvi\u200C\u200C\u200C 5\u200D'), 'Ra\u200Dvi\u200C 5');
  assert.equal(cleanText('\u200C\u200D\u200C'), '');
  assert.equal(cleanText('a\u0000b\u001B[31mc\u202Ed\u2066e\u200Bf\uFEFFg\u00ADh\u3164i\u{E0041}j'), 'ab[31mcdefghij');
  assert.equal(cleanText('half \uD83D emoji'), 'half emoji');
});

test('spaces, lines, spelling and length are made even', () => {
  assert.equal(cleanText('  12\tGandhi\r\n Road\u00A0 '), '12 Gandhi Road');
  assert.equal(cleanText('one\r\ntwo\n\n\n\nthree', { lines: true }), 'one\ntwo\n\nthree');
  assert.equal(cleanText('Jose\u0301'), 'Jos\u00E9');
  assert.equal(cleanText('ab\u{1F382}', { max: 3 }), 'ab', 'a picture is not cut in half');
  for (const other of [undefined, null, 5, true, ['text'], { text: 'text' }]) assert.equal(cleanText(other), '');
});

test('emoji stay in an address and are left out of a name', () => {
  assert.equal(cleanText('Blue gate \u{1F3E0}'), 'Blue gate \u{1F3E0}');
  assert.equal(cleanName('Meera \u{1F382}\u{1F44D}\u{1F3FD}\u{1F1EE}\u{1F1F3}'), 'Meera');
  assert.equal(isName(cleanName('\u{1F382}\u{1F382}')), false);
});

test('names', () => {
  for (const good of ["D'Souza", 'D’Souza', 'José Álvarez', 'M/s. Lakshmi & Sons', 'K. V. S. Rao (Chirala)', 'Flat #4, Sai', 'Anne-Marie', 'Raju 2']) {
    assert.ok(isName(good), good);
  }
  for (const bad of ['A', '12345', '...', '<b>Ravi</b>', '=1+1', 'Ravi; DROP TABLE', 'Ravi {{7*7}}', `R${'a'.repeat(MAX.name)}`]) {
    assert.equal(isName(bad), false, bad);
  }
});

test('phone numbers as people in India write them', () => {
  for (const good of ['9290088397', '+91 92900 88397', '+91-92900-88397', '092900 88397', '(08594) 234567', '9 2 9 0 0 8 8 3 9 7 0', '+44 20 7946 0958']) {
    assert.ok(isPhone(good), good);
  }
  for (const bad of ['', '92900', '----------', '9290088397 or 9848012345', '+91 92900 88397 98480 12345', '٩٢٩٠٠٨٨٣٩٧', '92900\u202E88397']) {
    assert.equal(isPhone(bad), false, bad);
  }
});

test('email addresses', () => {
  for (const good of ['ravi@example.in', 'ravi.k+cakes@mail.example.co.in', "o'neil@example.com", 'రవి@ఉదాహరణ.భారత్']) assert.ok(isEmail(good), good);
  for (const bad of ['ravi', 'ravi@', '@example.in', 'ravi@example', 'a b@example.in', 'a@b@example.in', 'a@example..in', '<a@example.in>', 'a@example.in,b@example.in']) {
    assert.equal(isEmail(bad), false, bad);
  }
});

test('days and numbers', () => {
  assert.ok(isCalendarDay('2028-02-29'));
  for (const bad of ['2026-02-29', '2026-13-01', '2026-1-1', '25-12-2026', '2026-12-25T00:00:00Z', '']) assert.equal(isCalendarDay(bad), false, bad);
  assert.deepEqual([toNumber(5), toNumber('5'), toNumber(' -2.5 ')], [5, 5, -2.5]);
  for (const bad of ['', ' ', '1e9', '0x10', 'Infinity', '5 rupees', true, null, undefined, [5], { valueOf: () => 5 }]) {
    assert.ok(Number.isNaN(toNumber(bad)), String(bad));
  }
});

test('no rule can be made slow by a long or tangled text', () => {
  const long = 400_000;
  for (const text of ['a'.repeat(long), '\u200C'.repeat(long), 'a\u200C'.repeat(long / 2), ' \n'.repeat(long / 2), `a@${'.'.repeat(long)}@`, '0'.repeat(long), '('.repeat(long)]) {
    const started = Date.now();
    cleanText(text);
    cleanText(text, { lines: true });
    isName(cleanName(text));
    isEmail(text);
    isPhone(text);
    isCalendarDay(text);
    toNumber(text);
    assert.ok(Date.now() - started < 1500, `${text.slice(0, 6)}... took ${Date.now() - started} ms`);
  }
});
