import { NextRequest, NextResponse } from "next/server";

interface BrandfetchFormat {
  src: string;
  format: string;
  width?: number;
  height?: number;
}

interface BrandfetchLogo {
  type: string;
  theme?: string;
  formats: BrandfetchFormat[];
}

interface BrandfetchResponse {
  name?: string;
  domain?: string;
  logos?: BrandfetchLogo[];
}

const logoCache = new Map<
  string,
  { src: string | null; name?: string; fetchedAt: number }
>();

const CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

function pickBestLogoUrl(logos: BrandfetchLogo[] | undefined): string | null {
  if (!logos || logos.length === 0) return null;

  const pickFormat = (formats: BrandfetchFormat[]): string | null => {
    const svg = formats.find((f) => f.format === "svg");
    if (svg?.src) return svg.src;
    const png = formats.find((f) => f.format === "png");
    if (png?.src) return png.src;
    const webp = formats.find((f) => f.format === "webp");
    if (webp?.src) return webp.src;
    return formats[0]?.src ?? null;
  };

  // Prefer light-themed symbols/icons (they pop on our dark stage cards)
  const priorities: Array<(l: BrandfetchLogo) => boolean> = [
    (l) => l.type === "symbol" && l.theme === "light",
    (l) => l.type === "icon" && l.theme === "light",
    (l) => l.type === "symbol",
    (l) => l.type === "icon",
    (l) => l.type === "logo" && l.theme === "light",
    (l) => l.type === "logo",
  ];

  for (const predicate of priorities) {
    const match = logos.find((l) => predicate(l) && l.formats?.length > 0);
    if (match) {
      const url = pickFormat(match.formats);
      if (url) return url;
    }
  }

  return null;
}

export async function GET(req: NextRequest) {
  const domain = req.nextUrl.searchParams.get("domain")?.trim().toLowerCase();
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    return NextResponse.json(
      { error: "Valid domain query param is required" },
      { status: 400 }
    );
  }

  const cached = logoCache.get(domain);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return NextResponse.json({
      domain,
      logoUrl: cached.src,
      name: cached.name,
      cached: true,
    });
  }

  const apiKey = process.env.BRANDFETCH_API_KEY;
  if (!apiKey) {
    return NextResponse.json({
      domain,
      logoUrl: null,
      warning: "BRANDFETCH_API_KEY not configured",
    });
  }

  try {
    const res = await fetch(
      `https://api.brandfetch.io/v2/brands/${encodeURIComponent(domain)}`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        next: { revalidate: 43200 },
      }
    );

    if (!res.ok) {
      return NextResponse.json({
        domain,
        logoUrl: null,
        status: res.status,
      });
    }

    const data = (await res.json()) as BrandfetchResponse;
    const logoUrl = pickBestLogoUrl(data.logos);

    logoCache.set(domain, {
      src: logoUrl,
      name: data.name,
      fetchedAt: Date.now(),
    });

    return NextResponse.json({
      domain,
      logoUrl,
      name: data.name,
    });
  } catch (err) {
    console.error("Brandfetch error:", err);
    return NextResponse.json({
      domain,
      logoUrl: null,
      error: "Failed to fetch brand logo",
    });
  }
}
