/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Emit a minimal self-contained server for small Docker images.
  output: "standalone",
};
module.exports = nextConfig;
