/** @type {import('next').NextConfig} */
const securityHeaders = [
  // Prevents clickjacking — nobody can embed BOC in an iframe
  { key: 'X-Frame-Options', value: 'DENY' },
  // Stops browsers from guessing file types (prevents MIME sniffing attacks)
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Controls how much referrer info is sent when clicking links
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Forces HTTPS for 1 year — no downgrade to HTTP
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  // Disables browser features BOC doesn't need
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  // Prevents XSS attacks by controlling what scripts can run
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://www.googletagmanager.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in https://boc-scroll-assets.netlify.app https://www.google-analytics.com https://www.googletagmanager.com",
      // Scroll-world hero clips are served from a dedicated Netlify assets CDN
      // (kept out of the repo). Byte-range 206 verified.
      "media-src 'self' https://boc-scroll-assets.netlify.app",
      "connect-src 'self' https://*.supabase.co https://*.supabase.in wss://*.supabase.co https://api.stripe.com https://www.google-analytics.com https://region1.google-analytics.com https://www.googletagmanager.com",
      "frame-src https://js.stripe.com https://hooks.stripe.com",
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; '),
  },
]

const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        // Homepage HTML is identical for every visitor, so Netlify's CDN may
        // keep it for 5 minutes and serve a stale copy for up to a day while it
        // refreshes in the background. Cuts the ~3.7s server wait for most
        // visits. Cleared automatically on every deploy. Browsers still
        // revalidate (Cache-Control is untouched). middleware.ts skips '/' so
        // this response never carries Set-Cookie.
        source: '/',
        headers: [
          {
            key: 'Netlify-CDN-Cache-Control',
            value: 'public, durable, s-maxage=300, stale-while-revalidate=86400',
          },
        ],
      },
      {
        // Same-origin hero clip for phones. Immutable only for this exact
        // content-hashed file; a new clip ships under a new name.
        source: '/videos/boc-hero-office-m.9b623342.mp4',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ]
  },
  async redirects() {
    return [
      {
        source: '/guarantee',
        destination: '/refund-policy',
        permanent: true,
      },
    ]
  },
  images: {
    // Serve AVIF/WebP variants (AVIF ~50% smaller than PNG for the hero).
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: '**.supabase.in' },
      { protocol: 'http', hostname: 'localhost' },
    ],
  },
  experimental: {
    serverActions: true,
  },
}

module.exports = nextConfig
