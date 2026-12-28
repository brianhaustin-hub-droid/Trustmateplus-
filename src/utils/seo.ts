/**
 * Dynamic SEO metadata helper for public TrustMatePlus pages.
 * Sets document title, meta description, canonical URL, OpenGraph/Twitter tags,
 * and Schema.org JSON-LD without exposing private provider data.
 */

export interface SeoPayload {
  title: string;
  description: string;
  path?: string;
  jsonLd?: Record<string, unknown> | null;
}

function setMetaTag(selector: string, attr: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export function applySeo({ title, description, path = '/', jsonLd }: SeoPayload): void {
  if (typeof document === 'undefined') return;
  document.title = title;

  setMetaTag('meta[name="description"]', 'name', 'description', description);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', description);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', description);

  const origin = window.location.origin;
  const canonicalUrl = `${origin}/#${path.startsWith('/') ? path : `/${path}`}`;
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', path === '/' ? `${origin}${window.location.pathname}` : canonicalUrl);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);

  const existingScript = document.head.querySelector('script[data-dynamic-seo="true"]');
  if (existingScript) {
    existingScript.remove();
  }
  if (jsonLd) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-dynamic-seo', 'true');
    script.textContent = JSON.stringify(jsonLd);
    document.head.appendChild(script);
  }
}

export function applyDynamicFavicon(faviconDataUrl: string | null): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'icon');
    document.head.appendChild(link);
  }
  link.setAttribute(
    'href',
    faviconDataUrl || '/assets/aistudio/file_00000000b4ec92468c39a5f22f10b91c_7dfa9870.png'
  );
}
