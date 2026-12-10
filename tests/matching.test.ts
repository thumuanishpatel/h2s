import { describe, expect, it } from 'vitest';
import { getZoneDistance } from '../shared/campus.js';
import {
  passesStageOneCandidateFilter,
  redactSensitiveText,
  scoreItemPair,
  scoreTemporalPlausibility
} from '../shared/matching.js';
import type { ItemReport } from '../shared/schemas.js';

function makeReport(overrides: Partial<ItemReport>): ItemReport {
  return {
    id: 'rep_test',
    type: 'lost',
    status: 'open',
    title: 'White Apple AirPods Pro Case',
    description: 'Lost white AirPods Pro case near library with yellow triangle sticker.',
    redactedDescription: 'Lost white AirPods Pro case near library with yellow triangle sticker.',
    piiDetected: [],
    category: 'electronics',
    zoneId: 'main-library',
    locationNote: '2nd floor',
    eventTime: '2026-12-09T10:00:00.000Z',
    createdAt: '2026-12-09T10:05:00.000Z',
    reporterName: 'Aarav',
    reporterContact: 'aarav@campus.edu',
    imageDataUrl: '',
    traits: {
      category: 'electronics',
      colors: ['white'],
      material: 'plastic',
      brandOrModel: 'Apple',
      visibleFeatures: ['decorative sticker'],
      uncertaintyNotes: [],
      privateVerificationFacts: [],
      altText: 'Lost electronics',
      keywords: ['apple', 'airpods', 'pro', 'white', 'sticker']
    },
    ...overrides
  };
}

describe('PII Redaction & Two-Stage Matching Engine', () => {
  it('redacts emails, phone numbers, and student IDs', () => {
    const res = redactSensitiveText(
      'Found ID STU-2026-8841, call 987-654-3210 or email owner@campus.edu'
    );
    expect(res.redactedDescription).toContain('[REDACTED STUDENT CODE]');
    expect(res.redactedDescription).toContain('[REDACTED PHONE]');
    expect(res.redactedDescription).toContain('[REDACTED EMAIL]');
    expect(res.piiDetected).toEqual(
      expect.arrayContaining(['student-roll-code', 'phone', 'email'])
    );
  });

  it('computes campus zone hop distances accurately', () => {
    const same = getZoneDistance('main-library', 'main-library');
    const adj = getZoneDistance('main-library', 'innovation-lab');
    const far = getZoneDistance('main-library', 'sports-complex');
    expect(same.hops).toBe(0);
    expect(adj.hops).toBe(1);
    expect(far.hops).toBeGreaterThan(adj.hops);
  });

  it('prunes incompatible categories and inverted timestamps in Stage 1 gate', () => {
    const lost = makeReport({ type: 'lost', eventTime: '2026-12-09T14:00:00.000Z' });
    const compatible = makeReport({
      id: 'rep_ok',
      type: 'found',
      eventTime: '2026-12-09T14:30:00.000Z'
    });
    const wrongCategory = makeReport({
      id: 'rep_cat',
      type: 'found',
      category: 'bottle-gear'
    });
    const tooEarly = makeReport({
      id: 'rep_early',
      type: 'found',
      eventTime: '2026-12-09T05:00:00.000Z'
    });

    expect(passesStageOneCandidateFilter(lost, compatible)).toBe(true);
    expect(passesStageOneCandidateFilter(lost, wrongCategory)).toBe(false);
    expect(passesStageOneCandidateFilter(lost, tooEarly)).toBe(false);
  });

  it('penalizes impossible timestamps where item was found long before loss', () => {
    const plausible = scoreTemporalPlausibility(
      '2026-12-09T10:00:00.000Z',
      '2026-12-09T11:15:00.000Z'
    );
    const implausible = scoreTemporalPlausibility(
      '2026-12-09T14:00:00.000Z',
      '2026-12-09T09:00:00.000Z'
    );
    expect(plausible.score).toBeGreaterThan(0.9);
    expect(implausible.score).toBeLessThan(0.2);
  });

  it('scores matching opposite reports high and mismatched categories low', () => {
    const lost = makeReport({ type: 'lost' });
    const foundSame = makeReport({
      id: 'rep_found',
      type: 'found',
      zoneId: 'innovation-lab',
      eventTime: '2026-12-09T11:00:00.000Z'
    });
    const foundMismatch = makeReport({
      id: 'rep_bottle',
      type: 'found',
      category: 'bottle-gear',
      title: 'Steel Bottle',
      traits: {
        category: 'bottle-gear',
        colors: ['blue'],
        material: 'steel',
        brandOrModel: 'Hydro Flask',
        visibleFeatures: [],
        uncertaintyNotes: [],
        privateVerificationFacts: [],
        altText: 'Bottle',
        keywords: ['blue', 'bottle']
      }
    });

    const matchScore = scoreItemPair(lost, foundSame);
    const mismatchScore = scoreItemPair(lost, foundMismatch);

    expect(matchScore.confidence).toBeGreaterThanOrEqual(0.75);
    expect(mismatchScore.confidence).toBeLessThan(0.25);
  });
});
