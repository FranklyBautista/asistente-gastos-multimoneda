import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

/** Solo las páginas públicas se indexan; el panel pide sesión y no tiene nada que buscar. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/descargar", "/privacidad"], disallow: "/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
