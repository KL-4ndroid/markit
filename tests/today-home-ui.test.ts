import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const home = read('app/page.tsx');
const detail = read('components/markets/MarketDetailScreen.tsx');
const staffDetail = read('components/markets/StaffMarketDetailView.tsx');
const photoFlow = read('hooks/useSalesPhotoEvidenceFlow.ts');

assert.match(home, /<h1[^>]*>\{greeting\}<\/h1>/);
assert.match(home, /\{formatDateLabel\(now\)\}/);
assert.doesNotMatch(home, /<h1[^>]*>今日<\/h1>/);
assert.doesNotMatch(home, /logo-alpha\.png/);
assert.doesNotMatch(home, /<SyncStatusIndicator|<IconButton/);
assert.match(home, /buildTodayViewModel\(allMarkets, now\)/);
assert.match(home, /isStaff \? '你的今日工作' : '今天的營運重點'/);
assert.match(home, /待補照片 \$\{pendingPhotoItems\.length\} 筆/);
assert.match(home, /import \{ buildMarketDetailHref \} from '@\/lib\/navigation\/market-detail-route'/);
assert.match(home, /router\.push\(buildMarketDetailHref\(marketId, \{ task, returnTo: 'today' \}\)\)/);
assert.match(home, /DASHBOARD_ROLE_NOT_READY_OWNER_ID/);
assert.match(home, /ownerId:\s*scopedOwnerId/);
assert.doesNotMatch(home, /useMonthlyStats|本月概覽|currentPlan|showUserMenu|<MarketCard/);
assert.doesNotMatch(home, /confirmDiscardLocalChangesForSignOut|\bsignOut\s*\(/);

assert.match(detail, /useSearchParams\(\)/);
assert.match(detail, /initialView:\s*canAnalyze && searchParams\.get\('task'\) === 'pending-photos' \? 'pending_list' : undefined/);
assert.match(staffDetail, /initialView:\s*initialPhotoEvidenceView/);
assert.match(photoFlow, /dispatch\(\{ type: initialView === 'pending_list' \? 'OPEN_PENDING_LIST' : 'CLOSE' \}\)/);
assert.match(photoFlow, /\[actorId, marketId, initialView\]/);
assert.match(photoFlow, /dispatch\(\{ type: 'OPEN_PENDING_LIST' \}\)/);

console.log('PASS role-aware today home and direct task entry');

const homeCss = read('app/globals.css');
const coastalCard = read('components/home/TodayMarketCard.tsx');
assert.match(home, /<CoastalHomeArtwork \/>/);
assert.match(home, /coastal-home-hero/);
assert.match(homeCss, /\.coastal-home\s*\{/);
assert.match(homeCss, /\.coastal-home \.coastal-home-cta/);
assert.match(coastalCard, /onClick=\{onStart \?\? onOpen\}/);
assert.match(coastalCard, /isLoading=\{isStarting\}/);
assert.match(home, /await startMarket\(marketId\)/);
assert.match(home, /roleRefreshState\.isAuthorizationFresh/);
assert.match(home, /canViewOwnerPlanning &&/);
assert.match(home, /photoReminders\.refresh/);
assert.match(home, /marketsLoading \|\| marketsError/);
console.log('PASS FDR coastal home scope and preserved today action contracts');
