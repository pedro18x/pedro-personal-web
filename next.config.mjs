/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Public artwork has stable filenames (a changed drawing gets a new one, or
  // a returning visitor sees the old). Reuse it across visits, then
  // revalidate in the background so a new print can replace the old one.
  async headers() {
    const pictures = [
      "/art/:path*",
      "/kite/:file.webp",
      "/kite/:file.jpg",
      "/backs/:path*",
      "/projects/:path*",
      "/pack-:file.webp",
      "/pack-:file.avif",
    ].map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
      ],
    }));
    // A link to a card shows that card's picture first, and every address of
    // the home page has the same HTML: the card's own is asked for from here,
    // ahead of the pack's. The same file and sizes as .dealt-one's (DealtCards).
    const linked = ["pedro", "learning", "interests", "github", "work"].map((id, i) => {
      const picture = `/projects/card-${i + 1}`;
      return {
        source: "/",
        has: [{ type: "query", key: "card", value: id }],
        headers: [
          {
            key: "Link",
            value:
              `<${picture}@3x.webp>; rel=preload; as=image; fetchpriority=high; ` +
              `imagesrcset="${picture}@2x.webp 504w, ${picture}@3x.webp 880w"; ` +
              `imagesizes="(max-width: 599px) 84vw, 52vh"`,
          },
        ],
      };
    });
    return [...pictures, ...linked];
  },
  // `next lint` and the build's lint cover the tests and the email template too.
  eslint: { dirs: ["app", "components", "lib", "emails", "tests"] },
};

export default nextConfig;
