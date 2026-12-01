// Harmless synthetic probe; no credentials, account data or upstream requests.
export const dynamic = 'force-dynamic';
export function GET() {
  return Response.json(
    { status: 'fixture_only', marker: 'STALLIGHT_ADMIN_ISOLATION_A00_06_SERVER' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
