/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  serverExternalPackages: ['pdfjs-dist'],
  outputFileTracingIncludes: {
    '/api/qa/reseed': [
      './drizzle/**',
      './scripts/fixtures/**',
      './src/data/scripts/music/**',
    ],
  },
  typescript: {
    tsconfigPath:
      process.env.NEXT_TSCONFIG_PATH || 'tsconfig.json',
  },
  webpack: (config, { isServer, webpack }) => {
    if (!isServer) {
      // Emscripten WASM bundles (e.g. verovio) contain Node-only `node:module` branches
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
          resource.request = resource.request.replace(/^node:/, '');
        })
      );
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        module: false,
        crypto: false,
      };
    }
    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'files.baserow.io',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'cdn.pixabay.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'open-backstage.org',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '**.digitaloceanspaces.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
