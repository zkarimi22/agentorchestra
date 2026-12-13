"use client";

import { useEffect, useState } from "react";

const clientLogoCache = new Map<string, string | null>();
const inflightRequests = new Map<string, Promise<string | null>>();
const loadedImageCache = new Map<string, HTMLImageElement | null>();
const inflightImages = new Map<string, Promise<HTMLImageElement | null>>();

export function getSameOriginBrandLogoUrl(domain: string): string {
  return `/api/brandfetch?domain=${encodeURIComponent(domain)}&image=1`;
}

async function fetchBrandLogo(domain: string): Promise<string | null> {
  if (clientLogoCache.has(domain)) {
    return clientLogoCache.get(domain) ?? null;
  }

  const existing = inflightRequests.get(domain);
  if (existing) return existing;

  const promise = fetch(
    `/api/brandfetch?domain=${encodeURIComponent(domain)}`
  )
    .then((res) => (res.ok ? res.json() : { logoUrl: null }))
    .then((data: { logoUrl?: string | null }) => {
      const url = data.logoUrl ?? null;
      clientLogoCache.set(domain, url);
      inflightRequests.delete(domain);
      return url;
    })
    .catch(() => {
      clientLogoCache.set(domain, null);
      inflightRequests.delete(domain);
      return null;
    });

  inflightRequests.set(domain, promise);
  return promise;
}

/**
 * Loads a CORS-safe same-origin HTMLImageElement for drawing onto the
 * Strategy B recording canvas without tainting it.
 */
export function loadBrandLogoImage(
  domain: string
): Promise<HTMLImageElement | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (loadedImageCache.has(domain)) {
    return Promise.resolve(loadedImageCache.get(domain) ?? null);
  }

  const existing = inflightImages.get(domain);
  if (existing) return existing;

  const promise = fetchBrandLogo(domain).then(
    (url) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        if (!url) {
          loadedImageCache.set(domain, null);
          inflightImages.delete(domain);
          resolve(null);
          return;
        }
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          loadedImageCache.set(domain, img);
          inflightImages.delete(domain);
          resolve(img);
        };
        img.onerror = () => {
          loadedImageCache.set(domain, null);
          inflightImages.delete(domain);
          resolve(null);
        };
        img.src = url;
      })
  );

  inflightImages.set(domain, promise);
  return promise;
}

export function getCachedBrandLogoImage(
  domain: string
): HTMLImageElement | null {
  return loadedImageCache.get(domain) ?? null;
}

interface BrandLogoProps {
  domain: string;
  provider: string;
  accentColor?: string;
  className?: string;
}

export function BrandLogo({
  domain,
  provider,
  accentColor = "#e5c07b",
  className = "w-10 h-10 sm:w-12 sm:h-12",
}: BrandLogoProps) {
  const [logoUrl, setLogoUrl] = useState<string | null>(
    () => clientLogoCache.get(domain) ?? null
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    if (clientLogoCache.has(domain)) {
      setLogoUrl(clientLogoCache.get(domain) ?? null);
      void loadBrandLogoImage(domain);
      return;
    }

    fetchBrandLogo(domain).then((url) => {
      if (active) setLogoUrl(url);
      if (url) void loadBrandLogoImage(domain);
    });

    return () => {
      active = false;
    };
  }, [domain]);

  if (logoUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt={`${provider} logo`}
        crossOrigin="anonymous"
        onError={() => setFailed(true)}
        className={`${className} object-contain select-none pointer-events-none drop-shadow-[0_2px_10px_rgba(255,255,255,0.08)]`}
      />
    );
  }

  const initials = provider.slice(0, 2).toUpperCase();
  return (
    <div
      className={`${className} rounded-2xl flex items-center justify-center font-oswald text-lg sm:text-xl font-semibold tracking-wider text-zinc-100 border border-white/10`}
      style={{
        background: `radial-gradient(circle at 30% 30%, ${accentColor}33, rgba(24,24,27,0.9))`,
      }}
      aria-label={`${provider} monogram`}
    >
      {initials}
    </div>
  );
}
