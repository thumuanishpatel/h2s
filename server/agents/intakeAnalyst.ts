import { callGeminiJson } from '../gemini.js';
import type { AppConfig } from '../config.js';
import {
  ITEM_CATEGORIES,
  type CreateReportInput,
  type ExtractedTraits,
  type ItemCategory,
  type PrivacySummary
} from '../../shared/schemas.js';
import { redactSensitiveText, tokenize } from '../../shared/matching.js';

const COLOR_WORDS = [
  'black', 'white', 'silver', 'gray', 'grey', 'blue', 'navy', 'red', 'green',
  'yellow', 'gold', 'orange', 'purple', 'pink', 'brown', 'charcoal', 'tan', 'clear'
];

const BRAND_WORDS = [
  'apple', 'airpods', 'samsung', 'sony', 'bose', 'hydro flask', 'hydroflask',
  'nike', 'adidas', 'lenovo', 'dell', 'hp', 'macbook', 'casio', 'yeti', 'stanley', 'jansport'
];

const MATERIAL_WORDS = [
  'leather', 'metal', 'steel', 'aluminum', 'plastic', 'silicone', 'fabric', 'canvas', 'glass', 'nylon'
];

function inferCategory(text: string, explicit?: ItemCategory): ItemCategory {
  if (explicit) return explicit;
  const lower = text.toLowerCase();
  if (/(airpod|earbud|headphone|laptop|phone|charger|watch|ipad|kindle|usb|mouse)/.test(lower)) {
    return 'electronics';
  }
  if (/(id card|student id|smart id|badge|pass|license)/.test(lower)) return 'id-card';
  if (/(wallet|purse|cardholder|bifold)/.test(lower)) return 'wallet';
  if (/(bottle|flask|tumbler|thermos|umbrella)/.test(lower)) return 'bottle-gear';
  if (/(key|keychain|fob)/.test(lower)) return 'keys';
  if (/(bag|backpack|tote|sling|pouch)/.test(lower)) return 'bag';
  if (/(book|notebook|textbook|calculator|pen)/.test(lower)) return 'books-stationery';
  return 'accessories';
}

function extractDeterministicTraits(input: CreateReportInput): ExtractedTraits {
  const combined = `${input.title} ${input.description} ${input.finderPrivateNotes ?? ''}`.trim();
  const lower = combined.toLowerCase();

  const colors = COLOR_WORDS.filter((color) => new RegExp(`\\b${color}\\b`, 'i').test(lower));
  const brandFound = BRAND_WORDS.find((b) => lower.includes(b)) ?? null;
  const materialFound = MATERIAL_WORDS.find((m) => new RegExp(`\\b${m}\\b`, 'i').test(lower)) ?? null;
  const category = inferCategory(combined, input.category);

  const visibleFeatures: string[] = [];
  if (lower.includes('sticker')) visibleFeatures.push('decorative sticker');
  if (lower.includes('scratch') || lower.includes('dent')) visibleFeatures.push('surface wear/dent');
  if (lower.includes('lanyard')) visibleFeatures.push('attached lanyard');
  if (lower.includes('leather')) visibleFeatures.push('leather finish');
  if (lower.includes('metal') || lower.includes('steel')) visibleFeatures.push('metal body');
  if (lower.includes('green') && lower.includes('led')) visibleFeatures.push('green LED indicator');
  if (visibleFeatures.length === 0) {
    visibleFeatures.push(...tokenize(input.title).slice(0, 3));
  }

  const uncertaintyNotes: string[] = [];
  if (!input.imageDataUrl) {
    uncertaintyNotes.push('No photo attached; visual traits inferred strictly from text.');
  } else if (input.imageDataUrl.startsWith('data:image/svg+xml')) {
    uncertaintyNotes.push('Vector illustration preview supplied; fine surface wear cannot be verified.');
  }
  if (!brandFound) {
    uncertaintyNotes.push('Brand or model not explicitly confirmed.');
  }
  if (colors.length === 0) {
    uncertaintyNotes.push('Primary color unspecified in report.');
  }

  const privateFacts: string[] = [];
  if (input.finderPrivateNotes && input.finderPrivateNotes.trim().length > 0) {
    const clauses = input.finderPrivateNotes
      .split(/[.;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);
    privateFacts.push(...clauses);
  }
  if (privateFacts.length === 0 && input.type === 'found') {
    if (colors.length > 0) privateFacts.push(`Primary color is ${colors[0]}`);
    if (brandFound) privateFacts.push(`Brand/model matches ${brandFound}`);
    if (visibleFeatures[0]) privateFacts.push(`Visible trait: ${visibleFeatures[0]}`);
  }

  return {
    category,
    colors: colors.length > 0 ? colors : ['unspecified'],
    material: materialFound,
    brandOrModel: brandFound ? brandFound.replace(/\b\w/g, (c) => c.toUpperCase()) : null,
    visibleFeatures: Array.from(new Set(visibleFeatures)).slice(0, 6),
    uncertaintyNotes,
    privateVerificationFacts: Array.from(new Set(privateFacts)).slice(0, 5),
    altText: `${input.type === 'lost' ? 'Lost' : 'Found'} ${category.replace('-', ' ')}: ${input.title}`,
    keywords: Array.from(new Set(tokenize(`${input.title} ${input.description}`))).slice(0, 12)
  };
}

interface GeminiIntakeResponse {
  category?: string;
  colors?: string[];
  material?: string | null;
  brandOrModel?: string | null;
  visibleFeatures?: string[];
  uncertaintyNotes?: string[];
  privateVerificationFacts?: string[];
  altText?: string;
  keywords?: string[];
}

export async function runIntakeAnalyst(
  input: CreateReportInput,
  config: AppConfig
): Promise<{
  traits: ExtractedTraits;
  privacy: PrivacySummary;
  mode: 'gemini' | 'deterministic-fallback';
  latencyMs: number;
}> {
  const start = Date.now();
  const redaction = redactSensitiveText(input.description);
  const privacy: PrivacySummary = {
    redactedDescription: redaction.redactedDescription,
    piiDetected: redaction.piiDetected,
    publicSafetyNote:
      redaction.piiDetected.length > 0
        ? `Masked ${redaction.piiDetected.join(', ')} from public listing`
        : 'No public PII detected'
  };

  const fallbackTraits = extractDeterministicTraits(input);

  const geminiResult = await callGeminiJson<GeminiIntakeResponse>({
    apiKey: config.geminiApiKey,
    model: config.geminiModel,
    imageDataUrl: input.imageDataUrl,
    systemInstruction:
      'You are the Intake Analyst Agent for a campus Lost & Found system. Analyze the item photo (if provided) and text. Return ONLY strict JSON with keys: category, colors, material, brandOrModel, visibleFeatures, uncertaintyNotes, privateVerificationFacts, altText, keywords. Include honest uncertaintyNotes when lighting, angle, or missing details leave ambiguity. Keep privateVerificationFacts strictly for hidden ownership clues on found items and never include PII.',
    prompt: JSON.stringify({
      type: input.type,
      title: input.title,
      description: redaction.redactedDescription,
      finderPrivateNotes: input.finderPrivateNotes ?? '',
      allowedCategories: ITEM_CATEGORIES
    })
  });

  if (!geminiResult) {
    return {
      traits: fallbackTraits,
      privacy,
      mode: 'deterministic-fallback',
      latencyMs: Math.max(1, Date.now() - start)
    };
  }

  const validCategory = ITEM_CATEGORIES.includes(geminiResult.category as ItemCategory)
    ? (geminiResult.category as ItemCategory)
    : fallbackTraits.category;

  return {
    traits: {
      category: input.category ?? validCategory,
      colors:
        Array.isArray(geminiResult.colors) && geminiResult.colors.length > 0
          ? geminiResult.colors.slice(0, 5)
          : fallbackTraits.colors,
      material:
        typeof geminiResult.material === 'string' && geminiResult.material.trim()
          ? geminiResult.material.trim()
          : fallbackTraits.material,
      brandOrModel:
        typeof geminiResult.brandOrModel === 'string' && geminiResult.brandOrModel.trim()
          ? geminiResult.brandOrModel.trim()
          : fallbackTraits.brandOrModel,
      visibleFeatures:
        Array.isArray(geminiResult.visibleFeatures) && geminiResult.visibleFeatures.length > 0
          ? geminiResult.visibleFeatures.slice(0, 6)
          : fallbackTraits.visibleFeatures,
      uncertaintyNotes:
        Array.isArray(geminiResult.uncertaintyNotes) && geminiResult.uncertaintyNotes.length > 0
          ? geminiResult.uncertaintyNotes.slice(0, 4)
          : fallbackTraits.uncertaintyNotes,
      privateVerificationFacts:
        Array.isArray(geminiResult.privateVerificationFacts) &&
        geminiResult.privateVerificationFacts.length > 0
          ? geminiResult.privateVerificationFacts.slice(0, 5)
          : fallbackTraits.privateVerificationFacts,
      altText:
        typeof geminiResult.altText === 'string' && geminiResult.altText.trim()
          ? geminiResult.altText.trim()
          : fallbackTraits.altText,
      keywords:
        Array.isArray(geminiResult.keywords) && geminiResult.keywords.length > 0
          ? geminiResult.keywords.slice(0, 12)
          : fallbackTraits.keywords
    },
    privacy,
    mode: 'gemini',
    latencyMs: Math.max(1, Date.now() - start)
  };
}
