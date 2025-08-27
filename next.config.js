/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
    ],
  },

  // Se ainda aparecer aviso de "workspace root"
  // descomente a linha abaixo:
  // outputFileTracingRoot: __dirname,
};

module.exports = nextConfig;
