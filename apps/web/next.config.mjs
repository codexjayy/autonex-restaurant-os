/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    '@autonex/shared',
    '@autonex/types',
    '@autonex/permissions',
    '@autonex/validation',
    '@autonex/ui',
  ],
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
