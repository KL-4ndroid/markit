import assert from 'node:assert/strict';
import { readNoticeRange, readRecentNoticeRange, dateKey, shortStructuredRange , readDotDayPair, readDecoratedDaySequence } from '../lib/market-text-import/date-grammar';

assert.deepEqual(readNoticeRange('2026.6.19－21',2026),['2026-06-19','2026-06-20','2026-06-21']);
assert.deepEqual(readNoticeRange('2025 / 11 / 8（六）– 11 / 9（日）',2025),['2025-11-08','2025-11-09']);
assert.deepEqual(readRecentNoticeRange('2026-11-28','1/16-1/17 六日'),['2027-01-16','2027-01-17']);
assert.deepEqual(readRecentNoticeRange('2026-02-05','𝟤. 𝟩 — 𝟤. 𝟪 ㊅㊐'),['2026-02-07','2026-02-08']);
assert.deepEqual(readNoticeRange('2026/12/31-1/3',2026),['2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
assert.deepEqual(readNoticeRange('2026/02/30-03/02',2026),[]);
assert.deepEqual(readNoticeRange('2026/02/07(日)-02/08(日)',2026),[]);
assert.deepEqual(readNoticeRange('2026/02/08-02/07',2026),[]);
assert.deepEqual(readNoticeRange('2026/02/01-02/15',2026),[]);
assert.deepEqual(readNoticeRange('2024/02/28-02/29',2024),['2024-02-28','2024-02-29']);
assert.equal(dateKey(2026,2,29),null);
assert.deepEqual(shortStructuredRange(null,'2026-01-02'),[]);
console.log('market text import V2 pure date grammar passed');

assert.deepEqual(readNoticeRange('2022/12/17-12/18（六日）',2022),['2022-12-17','2022-12-18']);
assert.deepEqual(readNoticeRange('2022/12/17-12/18（五六）',2022),[]);

assert.deepEqual(readDotDayPair('2019-06-28','6/29.30（六.日）'),['2019-06-29','2019-06-30']);
assert.deepEqual(readDotDayPair('2019-06-28','6/29.30（五.六）'),[]);
assert.deepEqual(readDotDayPair('2019-06-28','6/28.30（五.日）'),[]);

assert.deepEqual(readDecoratedDaySequence('2025-10-08','𝟣𝟢. 𝟣𝟢 𓂃 𝟣𝟤 ㊄㊅㊐'),['2025-10-10','2025-10-11','2025-10-12']);
assert.deepEqual(readDecoratedDaySequence('2025-03-12','3. 15＋3. 16 ㊅㊐'),['2025-03-15','2025-03-16']);
assert.deepEqual(readDecoratedDaySequence('2025-03-12','3. 15＋3. 16 五六'),[]);
assert.deepEqual(readDecoratedDaySequence('2025-03-12','3. 15＋3. 17 六日一'),[]);
