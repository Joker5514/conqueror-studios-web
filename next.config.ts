import type { NextConfig } from "next";

const isPreviewOrStaging =
  process.env.VERCEL_TARGET_ENV === "preview" ||
  process.env.VERCEL_TARGET_ENV === "staging" ||
  process.env.VERCEL_ENV === "preview" ||
  process.env.RAILWAY_ENVIRONMENT_NAME === "staging";

const browserProxyBaseUrls = [
  process.env.PROXY_BASE_URL,
  process.env.GIC_PROXY_BASE_URL,
  process.env.BROWSER_PROXY_BASE_URL,
  process.env.GIC_BROWSER_PROXY_BASE_URL,
  process.env.BROWSER_CDP_PROXY_BASE_URL,
  process.env.GIC_BROWSER_CDP_PROXY_BASE_URL,
  process.env.LOCAL_NGROK_URL,
];

const toAllowedDevOrigin = (value: string | undefined): string | null => {
  const trimmedValue = value?.trim();
  if (!trimmedValue) {
    return null;
  }

  const normalizedValue = trimmedValue.includes("://")
    ? trimmedValue
    : `https://${trimmedValue}`;
  try {
    return new URL(normalizedValue).hostname.toLowerCase();
  } catch {
    return null;
  }
};

const allowedDevOrigins = Array.from(
  new Set([
    "127.0.0.1",
    ...browserProxyBaseUrls
      .map(toAllowedDevOrigin)
      .filter((origin): origin is string => origin !== null),
  ]),
);

// Report-only first (Dec 28, 2026 audit polish): the site loads Google
// Fonts, Next.js inline runtime, Supabase (env-configured origin), and a
// preview-only cofounder widget, so enforcing blind could break auth or
// preview tooling. Collect violations, then flip the header name to
// Content-Security-Policy to enforce.
const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://app.cofounder.co",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://app.cofounder.co",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: contentSecurityPolicyReportOnly,
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  allowedDevOrigins,
  turbopack: {
    // Keep Turbopack inside this repository when a parent directory contains
    // an unrelated workspace manifest.
    root: process.cwd(),
  },
  webpack: (config) => {
    if (isPreviewOrStaging) {
      config.optimization = {
        ...config.optimization,
        minimize: false,
      };
    }

    return config;
  },
};

export default nextConfig;
