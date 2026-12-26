const GENERIC_SUFFIX_WORDS = new Set([
  "courier",
  "couriers",
  "logistics",
  "logistic",
  "express",
  "services",
  "service",
  "transportation",
  "transport",
  "india",
  "pvt",
  "ltd",
  "limited",
  "private",
  "surface",
  "air",
  "delivery",
  "deliveries",
  "shipping",
  "parcel",
  "parcels",
  "supply",
  "chain",
  "ecommerce",
  "e-commerce",
  "cargo",
  "post",
]);

/** Marketplace brands that often appear alongside a separate delivery courier on shipping labels. */
const MARKETPLACE_BRAND_PATTERN = /^(?:amazon|flipkart|meesho|myntra|ajio|nykaa)(?:\b|\.)/i;

/**
 * Known courier families ordered with dedicated logistics brands BEFORE
 * marketplaces so labels mentioning both (e.g. "Flipkart" + "Ekart Logistics",
 * "Meesho" + "Valmo") prefer the actual delivery courier if Admin configured it.
 */
const COURIER_FAMILIES: ReadonlyArray<{
  id: string;
  ocrPattern: RegExp;
  carrierPattern: RegExp;
}> = [
  { id: "bluedart", ocrPattern: /bluedart|blue\s*dart/i, carrierPattern: /bluedart|blue\s*dart/i },
  { id: "delhivery", ocrPattern: /delhivery/i, carrierPattern: /delhivery/i },
  { id: "dtdc", ocrPattern: /\bdtdc\b|\bdidc\b/i, carrierPattern: /\bdtdc\b/i },
  { id: "xpressbees", ocrPattern: /xpressbees|xpress\s*bees|\bxb\b/i, carrierPattern: /xpress\s*bees?/i },
  { id: "shadowfax", ocrPattern: /shadow\s*fax/i, carrierPattern: /shadow\s*fax/i },
  { id: "ecomexpress", ocrPattern: /ecom\s*express/i, carrierPattern: /ecom\s*express/i },
  { id: "ekart", ocrPattern: /\bekart\b|\bfkl[a-z0-9]/i, carrierPattern: /\bekart\b/i },
  { id: "valmo", ocrPattern: /\bvalmo\b/i, carrierPattern: /\bvalmo\b/i },
  { id: "fedex", ocrPattern: /\bfed\s*ex\b/i, carrierPattern: /\bfed\s*ex\b/i },
  { id: "dhl", ocrPattern: /\bdhl\b/i, carrierPattern: /\bdhl\b/i },
  { id: "aramex", ocrPattern: /\baramex\b/i, carrierPattern: /\baramex\b/i },
  { id: "trackon", ocrPattern: /\btrackon\b/i, carrierPattern: /\btrackon\b/i },
  { id: "indiapost", ocrPattern: /india\s*post|speed\s*post/i, carrierPattern: /india\s*post|speed\s*post/i },
  { id: "amazon", ocrPattern: /amazon|amzl|\bamz\b|\bats\b/i, carrierPattern: /amazon|amzl|\bats\b/i },
  { id: "flipkart", ocrPattern: /flipkart|ekart|\bfkl[a-z0-9]/i, carrierPattern: /flipkart/i },
  { id: "meesho", ocrPattern: /meesho|valmo/i, carrierPattern: /meesho/i },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compactAlnum(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function stripGenericWords(value: string): string {
  const words = value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const core = words.filter((word) => !GENERIC_SUFFIX_WORDS.has(word));
  return (core.length > 0 ? core : words).join("");
}

function cleanConfiguredCarriers(carriers: readonly string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of carriers) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === "other") continue;
    const key = trimmed.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, trimmed);
  }
  return Array.from(byKey.values());
}

/** Words that commonly appear on the next label line after an empty "COURIER:" heading. */
const NON_COURIER_LABEL_WORDS = /^(?:awb|order|routing|weight|dimensions?|prepaid|cod|date|invoice|ship|deliver|return|seller|qty|total|price|phone|mobile|address|pin|zip)\b/i;

/**
 * Matches a candidate courier string (e.g. from labelParse or "Courier: ...") to an Admin-configured carrier option.
 * When `allowPrefixMatch` is true (explicit "COURIER: ..." field on the label), a truncated OCR prefix
 * like "De" (from "COURIER: Delhivery" clipped at the frame edge) uniquely matches "Delhivery".
 */
function matchCandidateToCarrier(
  candidate: string,
  carriers: readonly string[],
  options?: { allowPrefixMatch?: boolean },
): string | null {
  const trimmed = candidate.trim();
  if (!trimmed || carriers.length === 0) return null;
  if (NON_COURIER_LABEL_WORDS.test(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  const exact = carriers.find((carrier) => carrier.toLowerCase() === lower);
  if (exact) return exact;

  const compactCandidate = compactAlnum(trimmed);
  if (compactCandidate.length >= 2) {
    const compactMatch = carriers.find(
      (carrier) => compactAlnum(carrier) === compactCandidate,
    );
    if (compactMatch) return compactMatch;
  }

  const coreCandidate = stripGenericWords(trimmed);
  if (coreCandidate.length >= 3) {
    const coreMatch = carriers.find(
      (carrier) => stripGenericWords(carrier) === coreCandidate,
    );
    if (coreMatch) return coreMatch;
  }

  for (const family of COURIER_FAMILIES) {
    if (family.ocrPattern.test(trimmed)) {
      const matched = carriers.find((carrier) =>
        family.carrierPattern.test(carrier),
      );
      if (matched) return matched;
    }
  }

  if (coreCandidate.length >= 4) {
    const containsMatch = carriers.find((carrier) => {
      const compactCarrier = compactAlnum(carrier);
      return (
        compactCarrier.includes(coreCandidate) ||
        coreCandidate.includes(stripGenericWords(carrier))
      );
    });
    if (containsMatch && stripGenericWords(containsMatch).length >= 4) {
      return containsMatch;
    }
  }

  // Unique prefix match for edge-clipped OCR on explicit "COURIER: <prefix>" lines (e.g. "COURIER: De" -> "Delhivery").
  if (options?.allowPrefixMatch && compactCandidate.length >= 2) {
    const prefixMatches = carriers.filter((carrier) =>
      compactAlnum(carrier).startsWith(compactCandidate),
    );
    if (prefixMatches.length === 1) {
      return prefixMatches[0];
    }
    // Multiple variants of the same brand (e.g. "Delhivery" + "Delhivery Surface") — prefer the shortest base name.
    if (prefixMatches.length > 1) {
      const cores = new Set(prefixMatches.map(stripGenericWords));
      if (cores.size === 1) {
        return [...prefixMatches].sort((a, b) => a.length - b.length)[0];
      }
    }
  }

  return null;
}

function findDirectTextMatch(text: string, carriers: readonly string[]): string | null {
  const byLengthDesc = [...carriers].sort((a, b) => b.length - a.length);
  for (const carrier of byLengthDesc) {
    const tokens = carrier
      .trim()
      .split(/[\s.&/-]+/)
      .filter(Boolean);
    if (tokens.length === 0) continue;

    // Flexible separator allows "Blue Dart" to match "BLUEDART" or "Blue-Dart" in OCR text.
    const fullPattern = new RegExp(
      `\\b${tokens.map(escapeRegex).join("[\\s.&/-]*")}\\b`,
      "i",
    );
    if (fullPattern.test(text)) return carrier;
  }
  return null;
}

/**
 * Scans raw OCR shipping-label text directly against Admin-configured carrier names
 * so even custom couriers added in the Admin web portal (FedEx, Trackon, India Post,
 * Professional Couriers, etc.) are auto-selected in the dropdown.
 */
function matchRawOcrTextToCarrier(
  ocrText: string,
  carriers: readonly string[],
): string | null {
  const text = ocrText.trim();
  if (!text || carriers.length === 0) return null;

  // 1. Explicit "COURIER: ..." / "CARRIER: ..." label line takes highest priority
  //    (supports edge-clipped prefixes like "COURIER: De" -> "Delhivery").
  const labeled = text.match(
    /(?:\bcourier\b|\bcourie\b|\bcarrier\b)\s*[:#-]?\s*([A-Za-z][A-Za-z0-9 .&-]{1,32})/i,
  );
  if (labeled) {
    const fromLabeled = matchCandidateToCarrier(labeled[1], carriers, {
      allowPrefixMatch: true,
    });
    if (fromLabeled) return fromLabeled;
  }

  // 2. Direct occurrence of dedicated courier names before marketplace brand headers.
  const dedicatedCarriers = carriers.filter(
    (carrier) => !MARKETPLACE_BRAND_PATTERN.test(carrier.trim()),
  );
  const marketplaceCarriers = carriers.filter((carrier) =>
    MARKETPLACE_BRAND_PATTERN.test(carrier.trim()),
  );

  const directDedicated = findDirectTextMatch(text, dedicatedCarriers);
  if (directDedicated) return directDedicated;

  // 3. Dedicated courier alias families (before falling back to marketplace headers).
  for (const family of COURIER_FAMILIES) {
    if (!family.ocrPattern.test(text)) continue;
    const matched = carriers.find((carrier) =>
      family.carrierPattern.test(carrier),
    );
    if (matched) return matched;
  }

  // 4. Direct match against marketplace carrier entries (e.g. "Amazon", "Flipkart", "Meesho").
  const directMarketplace = findDirectTextMatch(text, marketplaceCarriers);
  if (directMarketplace) return directMarketplace;

  // 5. Core brand name match (without generic words like "Logistics" / "Express") when distinctive (>= 4 chars).
  const compactText = compactAlnum(text);
  const byLengthDesc = [...dedicatedCarriers, ...marketplaceCarriers].sort(
    (a, b) => b.length - a.length,
  );
  for (const carrier of byLengthDesc) {
    const core = stripGenericWords(carrier);
    if (core.length < 4) continue;
    const coreWordPattern = new RegExp(`\\b${escapeRegex(core)}\\b`, "i");
    if (coreWordPattern.test(text) || (core.length >= 6 && compactText.includes(core))) {
      return carrier;
    }
  }

  return null;
}

/** Unambiguous tracking/AWB prefixes used only when OCR text itself had no courier name. */
const AWB_PREFIX_COURIERS: ReadonlyArray<{ pattern: RegExp; carrierPattern: RegExp }> = [
  { pattern: /^FMP[A-Z0-9]{6,}/i, carrierPattern: /\bekart\b/i },
  { pattern: /^FMP[A-Z0-9]{6,}/i, carrierPattern: /flipkart/i },
  { pattern: /^(?:TBA|AMZ)[A-Z0-9]{6,}/i, carrierPattern: /amazon|amzl|\bats\b/i },
  { pattern: /^SF\d{8,}/i, carrierPattern: /shadow\s*fax/i },
];

/**
 * Resolves the best courier value for the Staff Scan Intake dropdown from OCR output:
 * 1. Matches raw OCR text / parsed courier against Admin-configured carriers (labeled line,
 *    dedicated carriers before marketplaces, spacing/suffix normalization, alias families).
 * 2. Falls back to unambiguous AWB prefixes (e.g. FMPP -> Ekart/Flipkart, TBA -> Amazon).
 * 3. Preserves the OCR-parsed courier string as fallback when Admin hasn't configured
 *    that courier yet so the dropdown keeps it visible under "Other (enter manually)".
 */
export function resolveCourierForDropdown(options: {
  ocrText?: string | null;
  parsedCourier?: string | null;
  awb?: string | null;
  carriers: readonly string[];
}): string | null {
  const configured = cleanConfiguredCarriers(options.carriers);
  const ocrText = (options.ocrText ?? "").trim();
  const parsedCourier = (options.parsedCourier ?? "").trim();
  const awb = (options.awb ?? "").trim();

  if (ocrText) {
    const fromText = matchRawOcrTextToCarrier(ocrText, configured);
    if (fromText) return fromText;
  }

  if (parsedCourier) {
    const fromParsed = matchCandidateToCarrier(parsedCourier, configured);
    if (fromParsed) return fromParsed;
    return parsedCourier;
  }

  if (awb && configured.length > 0) {
    for (const rule of AWB_PREFIX_COURIERS) {
      if (!rule.pattern.test(awb)) continue;
      const matched = configured.find((carrier) => rule.carrierPattern.test(carrier));
      if (matched) return matched;
    }
  }

  return null;
}
