export const DEFAULT_EMAIL_LOGO_URL
  = "cid:beforelisted-email-logo.png";
export const EMAIL_LOGO_CONTENT_ID = "cid:beforelisted-email-logo.png";
// BeforeListed-owned links (email, referral links, redirects) point at the
// production site by default. A non-production deployment such as staging or
// the temporary acceptance environment names its own frontend origin with
// PUBLIC_SITE_URL so testers are never sent to production. The value comes
// only from server configuration, never from request headers; anything other
// than a plain HTTPS origin is ignored and the production site is used.
export const EMAIL_SITE_URL = "https://beforelisted.com";
const LEGACY_EMAIL_SITE_URL_PATTERN
  = /https?:\/\/rental-pennymore-frontend\.vercel\.app(?=[/"'<\s]|$)/gi;

export function parsePublicSiteOrigin(value?: string | null): string | null {
  if (!value?.trim())
    return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
      return null;
    if (url.pathname !== "" && url.pathname !== "/")
      return null;
    return url.origin;
  }
  catch {
    return null;
  }
}

/** Site origin without a trailing slash, safe to append "/path" to. */
export function siteOrigin(): string {
  return parsePublicSiteOrigin(process.env.PUBLIC_SITE_URL) ?? EMAIL_SITE_URL;
}

export function emailSiteUrl(path: string = "/"): string {
  return `${siteOrigin()}${path.startsWith("/") ? path : `/${path}`}`;
}

export function replaceLegacyEmailSiteUrls(html: string): string {
  return html.replace(LEGACY_EMAIL_SITE_URL_PATTERN, siteOrigin());
}

function stripWrappingQuotes(value: string): string {
  return value
    .trim()
    .replace(/^(["']|%22|%27)+/, "")
    .replace(/(["']|%22|%27)+$/, "");
}

export function normalizeEmailLogoUrl(logoUrl?: string): string {
  const candidate = stripWrappingQuotes(logoUrl || DEFAULT_EMAIL_LOGO_URL);

  if (candidate.startsWith("cid:")) {
    return EMAIL_LOGO_CONTENT_ID;
  }

  try {
    const parsedUrl = new URL(candidate);
    if (!["https:", "http:"].includes(parsedUrl.protocol)) {
      return DEFAULT_EMAIL_LOGO_URL;
    }

    if (parsedUrl.hostname.includes("postimg.cc")) {
      return DEFAULT_EMAIL_LOGO_URL;
    }

    return parsedUrl.toString();
  }
  catch {
    return DEFAULT_EMAIL_LOGO_URL;
  }
}

export function renderEmailLogo(
  logoUrl?: string,
  options: {
    alt?: string;
    className?: string;
    width?: number;
    marginBottom?: number;
  } = {},
): string {
  const {
    alt = "BeforeListed Logo",
    className = "logo",
    width = 190,
    marginBottom = 20,
  } = options;
  normalizeEmailLogoUrl(logoUrl);
  const src = EMAIL_LOGO_CONTENT_ID;

  return `<a href="${emailSiteUrl()}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;"><img src="${src}" width="${width}" alt="${alt}" class="${className}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:${width}px;max-width:100%;height:auto;margin:0 auto ${marginBottom}px auto;-ms-interpolation-mode:bicubic;"></a>`;
}
