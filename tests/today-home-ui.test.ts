import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const home = read('app/page.tsx');
const routeLoading = read('app/loading.tsx');
const loadingState = read('components/home/HomeLoadingState.tsx');
const homeFrame = read('components/home/HomePageFrame.tsx');
const staffBadge = read('components/staff/StaffBadge.tsx');
const detail = read('components/markets/MarketDetailScreen.tsx');
const staffDetail = read('components/markets/StaffMarketDetailView.tsx');
const photoFlow = read('hooks/useSalesPhotoEvidenceFlow.ts');

assert.match(home, /<h1[^>]*>\{greeting\}<\/h1>/);
assert.match(home, /<HomePageFrame header=/);
assert.match(home, /<HomeLoadingState[\s\S]*?onRetry=\{needsRetry \? \(\) => sync\(\) : undefined\}/);
assert.match(routeLoading, /return <HomeLoadingState \/>/);
assert.match(loadingState, /<HomePageFrame header=/);
assert.match(loadingState, /<HomeAppearanceAccent \/>/);
assert.match(loadingState, /<StaffBadge tone="default" placeholder \/>/);
assert.match(home, /<StaffBadge tone="default" \/>/);
assert.match(staffBadge, /placeholder = false/);
assert.match(staffBadge, /aria-hidden=\{placeholder \|\| undefined\}/);
assert.match(staffBadge, /border border-transparent bg-white\/20 text-transparent/);
assert.match(staffBadge, /inline-flex items-center gap-1\.5 rounded-full px-3 py-1/);
assert.match(loadingState, /role="status"/);
assert.match(loadingState, /onRetry \?/);
assert.match(loadingState, /min-h-11/);
assert.match(loadingState, /animate-pulse/, 'background behind sync dialog is a skeleton');
assert.doesNotMatch(loadingState, /ownerBrandName|ownerEmail|本月概覽|skeleton-shimmer/);
assert.doesNotMatch(routeLoading, /本月概覽|japanese-gradient-header/);
assert.match(homeFrame, /japanese-warm-header/);
assert.match(homeFrame, /max-w-3xl px-4 pb-8 pt-5 sm:px-6/);
assert.match(homeFrame, /safe-area-inset-top/);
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
