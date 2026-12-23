/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Public artwork has stable filenames (a changed drawing gets a new one, or
  // a returning visitor sees the old). Reuse it across visits, then
  // revalidate in the background so a new print can replace the old one.
  async headers() {
    return [
      "/art/:path*",
      "/kite/:file.webp",
      "/kite/:file.jpg",
      "/backs/:path*",
      "/pack-:file.webp",
      "/pack-:file.avif",
      "/palm-:file.webp",
    ].map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
      ],
    }));
  },
  // `next lint` and the build's lint cover the tests and the email template too.
  eslint: { dirs: ["app", "components", "lib", "emails", "tests"] },
};

export default nextConfig;
