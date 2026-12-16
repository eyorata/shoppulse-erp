/** @type {import('next').NextConfig} */
const backendOrigin =
  process.env.BACKEND_URL ||
  (process.env.NODE_ENV === "production"
    ? "https://shoppulse-erp-api.onrender.com"
    : "http://localhost:8000");

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
