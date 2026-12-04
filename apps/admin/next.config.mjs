import { fileURLToPath } from 'node:url';

/** A00-06 only: root lockfile supplies the framework; route discovery and output belong to this app. */
/** @type {import('next').NextConfig} */
const config = {
  // Dependency tracing may use the repository lockfile, but route discovery must stay in this app.
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  typescript: { tsconfigPath: 'tsconfig.json' },
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Cache-Control', value: 'no-store' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ],
    }];
  },
};
export default config;
