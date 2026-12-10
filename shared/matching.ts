import { getZoneDistance } from './campus.js';
import type { ItemCategory, ItemReport, SignalBreakdown } from './schemas.js';

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'near', 'by', 'from', 'my', 'i', 'is', 'was', 'it', 'this', 'that', 'left', 'lost',
  'found', 'item', 'missing', 'somewhere', 'around', 'please', 'help', 'campus'
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

export function jaccardSimilarity(tokensA: readonly string[], tokensB: readonly string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Redacts PII (campus IDs, emails, phone numbers, card sequences) from public text.
 */
export function redactSensitiveText(text: string): {
  redactedDescription: string;
  piiDetected: string[];
} {
  const detected: string[] = [];
  let output = text;

  const emailRegex = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
  if (emailRegex.test(output)) {
    detected.push('email');
    output = output.replace(emailRegex, '[REDACTED EMAIL]');
  }

  const phoneRegex = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3}\)?[\s-]?)\d{3}[\s-]?\d{4}\b/g;
  if (phoneRegex.test(output)) {
    detected.push('phone');
    output = output.replace(phoneRegex, '[REDACTED PHONE]');
  }

  const rollRegex = /\b(?:ID|ROLL|REG|STU)[-\s#:]*[A-Z0-9-]*\d[A-Z0-9-]{3,14}\b/gi;
  if (rollRegex.test(output)) {
    detected.push('student-roll-code');
    output = output.replace(rollRegex, '[REDACTED STUDENT CODE]');
  }

  const cardOrIdRegex = /\b(?:\d[\s-]?){8,16}\b/g;
  if (cardOrIdRegex.test(output)) {
    detected.push('id-or-card-number');
    output = output.replace(cardOrIdRegex, '[REDACTED ID]');
  }

  return {
    redactedDescription: output,
    piiDetected: Array.from(new Set(detected))
  };
}

const CATEGORY_COMPATIBILITY: Record<ItemCategory, readonly ItemCategory[]> = {
  electronics: ['accessories', 'bag'],
  'id-card': ['wallet', 'accessories'],
  wallet: ['id-card', 'accessories', 'bag'],
  accessories: ['electronics', 'wallet', 'keys', 'bottle-gear'],
  'books-stationery': ['bag'],
  'bottle-gear': ['accessories', 'bag'],
  keys: ['accessories', 'wallet'],
  bag: ['books-stationery', 'electronics', 'bottle-gear']
};

/**
 * Evaluates temporal plausibility between a lost timestamp and found timestamp.
 * Items found slightly before or shortly after a reported loss (accounting for human
 * estimation error up to 90 minutes) score highest; items found weeks apart or >12h before score low.
 */
export function scoreTemporalPlausibility(lostIso: string, foundIso: string): {
  score: number;
  note: string;
} {
  const lostMs = Date.parse(lostIso);
  const foundMs = Date.parse(foundIso);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { score: 0.4, note: 'Unverified timestamps' };
  }

  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);

  if (diffHours < -1.5) {
    return {
      score: 0.1,
      note: `Found ${Math.abs(diffHours).toFixed(1)}h before reported loss (unlikely)`
    };
  }
  if (diffHours <= 2) {
    return { score: 1.0, note: 'Tight window (< 2h between loss and discovery)' };
  }
  if (diffHours <= 12) {
    return { score: 0.85, note: `Found ${diffHours.toFixed(1)}h after loss` };
  }
  if (diffHours <= 48) {
    return { score: 0.65, note: `Found ${Math.round(diffHours)}h after loss` };
  }
  if (diffHours <= 168) {
    return { score: 0.42, note: `Found ${Math.round(diffHours / 24)}d after loss` };
  }
  return { score: 0.2, note: 'Over 7 days apart' };
}

/**
 * Stage 1 fast candidate gate: prunes incompatible categories or strongly inverted timelines
 * before running Stage 2 multi-signal ranking and LLM rationale generation.
 */
export function passesStageOneCandidateFilter(
  lostReport: ItemReport,
  foundReport: ItemReport
): boolean {
  const sameCategory = lostReport.category === foundReport.category;
  const relatedCategory = CATEGORY_COMPATIBILITY[lostReport.category]?.includes(foundReport.category);
  if (!sameCategory && !relatedCategory) return false;

  const lostMs = Date.parse(lostReport.eventTime);
  const foundMs = Date.parse(foundReport.eventTime);
  if (!Number.isNaN(lostMs) && !Number.isNaN(foundMs)) {
    const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);
    if (diffHours < -6) return false;
  }
  return true;
}

export function scoreItemPair(
  lostReport: ItemReport,
  foundReport: ItemReport
): {
  confidence: number;
  breakdown: SignalBreakdown;
  summaryNote: string;
} {
  const sameCategory = lostReport.category === foundReport.category;
  const relatedCategory = CATEGORY_COMPATIBILITY[lostReport.category]?.includes(foundReport.category);

  const categoryBonus = sameCategory ? 1.0 : relatedCategory ? 0.45 : 0.0;

  // Visual + extracted traits overlap (colors, material, brand, visible features, keywords)
  const lostVisualTokens = [
    ...lostReport.traits.colors,
    ...(lostReport.traits.material ? tokenize(lostReport.traits.material) : []),
    ...(lostReport.traits.brandOrModel ? tokenize(lostReport.traits.brandOrModel) : []),
    ...lostReport.traits.visibleFeatures.flatMap(tokenize),
    ...lostReport.traits.keywords
  ];
  const foundVisualTokens = [
    ...foundReport.traits.colors,
    ...(foundReport.traits.material ? tokenize(foundReport.traits.material) : []),
    ...(foundReport.traits.brandOrModel ? tokenize(foundReport.traits.brandOrModel) : []),
    ...foundReport.traits.visibleFeatures.flatMap(tokenize),
    ...foundReport.traits.keywords
  ];

  const brandExact =
    lostReport.traits.brandOrModel &&
    foundReport.traits.brandOrModel &&
    lostReport.traits.brandOrModel.toLowerCase() === foundReport.traits.brandOrModel.toLowerCase()
      ? 0.25
      : 0;

  const visualAndTraits = Math.min(
    1,
    jaccardSimilarity(lostVisualTokens, foundVisualTokens) * 1.35 + brandExact
  );

  // Text similarity across title + description
  const lostTextTokens = tokenize(`${lostReport.title} ${lostReport.description}`);
  const foundTextTokens = tokenize(`${foundReport.title} ${foundReport.description}`);
  const semanticText = Math.min(1, jaccardSimilarity(lostTextTokens, foundTextTokens) * 1.45);

  // Spatial proximity across campus zones
  const distance = getZoneDistance(lostReport.zoneId, foundReport.zoneId);
  const locationProximity = distance.normalizedProximity;

  // Temporal plausibility
  const temporal = scoreTemporalPlausibility(lostReport.eventTime, foundReport.eventTime);

  // Hard category mismatch filter: unrelated categories shouldn't cross threshold
  if (!sameCategory && !relatedCategory) {
    return {
      confidence: Number((visualAndTraits * 0.2 + locationProximity * 0.1).toFixed(2)),
      breakdown: {
        visualAndTraits: Number(visualAndTraits.toFixed(2)),
        semanticText: Number(semanticText.toFixed(2)),
        locationProximity: Number(locationProximity.toFixed(2)),
        temporalPlausibility: Number(temporal.score.toFixed(2)),
        categoryBonus
      },
      summaryNote: `Category mismatch (${lostReport.category} vs ${foundReport.category}).`
    };
  }

  const weighted =
    visualAndTraits * 0.38 +
    semanticText * 0.26 +
    locationProximity * 0.2 +
    temporal.score * 0.1 +
    categoryBonus * 0.06;

  const confidence = Number(Math.min(0.99, Math.max(0.01, weighted)).toFixed(2));

  return {
    confidence,
    breakdown: {
      visualAndTraits: Number(visualAndTraits.toFixed(2)),
      semanticText: Number(semanticText.toFixed(2)),
      locationProximity: Number(locationProximity.toFixed(2)),
      temporalPlausibility: Number(temporal.score.toFixed(2)),
      categoryBonus
    },
    summaryNote: `${distance.label}; ${temporal.note}.`
  };
}
