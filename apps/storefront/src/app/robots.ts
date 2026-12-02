import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_STOREFRONT_URL ?? "http://localhost:3000";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/cart", "/checkout", "/order/", "/account", "/login", "/register", "/api/"] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
