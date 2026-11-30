import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOrundumNotice } from '../sync/sync-announced-orundum.mjs';
import reviewed from '../../config/announced-orundum.json' with { type: 'json' };

const survey = { title: 'Questionnaire on Thunder in the Azure Dream', id: '1668', date: '2026-11-23', url: reviewed[0].source };
const source = '<p>Duration:</p><p>November 23, 00:00 - November 29, 23:59 (UTC-7)</p><p>Reward:</p><p>Orundum * 600</p><p>Reward Distribution:</p><p>All rewards will be distributed between <b>November 30, 00:00 - December 6, 23:59 (UTC-7)</b>.</p>';
test('verified questionnaire dates use the end of the announced delivery window', () => {
  assert.deepEqual(parseOrundumNotice(survey, source), reviewed[0]);
  assert.equal(parseOrundumNotice(survey, source.replace('Orundum', 'Headhunting permit')), null);
  assert.equal(parseOrundumNotice(survey, source.replace('Reward Distribution:', 'Distribution pending')), null);
});
test('maintenance requires an actual Orundum amount, maintenance time and scope', () => {
  const notice = { title: 'MAINTENANCE', date: '2026-11-21', id: '1665', url: survey.url };
  const text = '<p>November 23, 2026, 08:00-08:10 (UTC-7)</p><p>Compensation</p><p>Orundum * 200</p><p>Requirements to Receive Compensation</p><p>Players who created a character before maintenance.</p>';
  const grant = parseOrundumNotice(notice, text);
  assert.equal(grant?.title, 'Maintenance compensation · 2026-11-23');
  assert.equal(grant?.amount, 200);
  assert.equal(grant?.startAt, '2026-11-23T15:10:00.000Z');
  assert.equal(parseOrundumNotice(notice, text.replace('Orundum', 'Originite Prime')), null);
});
