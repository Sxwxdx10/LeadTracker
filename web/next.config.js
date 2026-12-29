/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  
  // Environment variables
  env: {
    CUSTOM_KEY: 'my-value',
  },
  
  // Image optimization
  images: {
    domains: ['localhost', 'leadtracker.com'],
    formats: ['image/webp', 'image/avif'],
  },
  
  // Headers for security
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
        ],
      },
    ];
  },
  
  // Redirects
  async redirects() {
    return [
      {
        source: '/home',
        destination: '/dashboard',
        permanent: true,
      },
    ];
  },
  
  // Rewrites for API proxy (development)
  async rewrites() {
    if (process.env.NODE_ENV === 'development') {
      return [
        {
          source: '/api/:path*',
          destination: `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'}/api/:path*`,
        },
      ];
    }
    return [];
  },
  
  // Webpack configuration
  webpack: (config, { buildId: _buildId, dev, isServer, defaultLoaders: _defaultLoaders, webpack: _webpack }) => {
    // Add custom webpack config here
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
    };

    // The layout and the pages both use the session and the language. They are too small for Next to share
    // by itself, so without this, every page downloads them twice.
    if (!dev && !isServer) {
      config.optimization.splitChunks.cacheGroups.session = {
        name: 'session',
        test: /[\\/]src[\\/]contexts[\\/](Auth|Language)Context\.tsx$/,
        chunks: 'all',
        enforce: true,
      };
    }
    
    return config;
  },
  
  // Output configuration
  output: 'standalone', // Required for Docker builds
  
  // Compression
  compress: true,
  
  // Power-ups
  poweredByHeader: false,
  
  // Internationalization (disabled for app directory)
  // i18n: {
  //   locales: ['en', 'fr'],
  //   defaultLocale: 'fr',
  //   localeDetection: true,
  // },
};

// Bundle analyzer
const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});

module.exports = withBundleAnalyzer(nextConfig);
