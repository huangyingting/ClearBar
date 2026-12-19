import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  typescript: {
    tsconfigPath: 'tsconfig.next.json',
  },
  async headers() {
    return [{
      // Everything except the isolated runner, which may be framed by this origin and sets its own policy.
      source: '/:path((?!runner$).*)',
      headers: [
        // No page may be framed (clickjacking of staff and account actions), and
        // no plugin, base-URL or cross-site form submission is allowed. Sign-in
        // forms may continue to the configured OAuth providers.
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com https://www.facebook.com" },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        // Dictation needs the microphone on this origin only; nothing else is used.
        { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)' },
      ],
    }];
  },
};

export default config;
