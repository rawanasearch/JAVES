const headers = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];
module.exports = { output: process.env.DOCKER_BUILD === "1" ? "standalone" : undefined, experimental: { serverComponentsExternalPackages: ["node-llama-cpp"] }, eslint: { ignoreDuringBuilds: true }, poweredByHeader: false, async headers() { return [{ source: "/(.*)", headers }]; } };
