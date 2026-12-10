import { callGeminiJson } from '../gemini.js';
import type { AppConfig } from '../config.js';
import { createId } from '../security.js';
import { passesStageOneCandidateFilter, scoreItemPair } from '../../shared/matching.js';
import type { ItemReport, MatchRecord } from '../../shared/schemas.js';

const MATCH_THRESHOLD = 0.45;

interface GeminiRationaleResponse {
  rationale?: string;
}

export async function runSpatioTemporalMatcher(
  newReport: ItemReport,
  existingReports: ItemReport[],
  existingMatches: MatchRecord[],
  config: AppConfig
): Promise<{
  createdMatches: MatchRecord[];
  stageOneCandidates: number;
  mode: 'gemini' | 'deterministic-fallback';
  latencyMs: number;
}> {
  const start = Date.now();
  const targetType = newReport.type === 'lost' ? 'found' : 'lost';
  const oppositePool = existingReports.filter(
    (item) => item.type === targetType && item.status !== 'recovered'
  );

  // Stage 1: fast category + temporal plausibility gate
  const candidates = oppositePool.filter((candidate) => {
    const lost = newReport.type === 'lost' ? newReport : candidate;
    const found = newReport.type === 'found' ? newReport : candidate;
    return passesStageOneCandidateFilter(lost, found);
  });

  const createdMatches: MatchRecord[] = [];
  let usedGemini = false;

  for (const candidate of candidates) {
    const lostReport = newReport.type === 'lost' ? newReport : candidate;
    const foundReport = newReport.type === 'found' ? newReport : candidate;

    const alreadyLinked = existingMatches.some(
      (m) => m.lostReportId === lostReport.id && m.foundReportId === foundReport.id
    );
    if (alreadyLinked) continue;

    const scored = scoreItemPair(lostReport, foundReport);
    if (scored.confidence < MATCH_THRESHOLD) continue;

    let rationale = `${Math.round(scored.confidence * 100)}% composite match (${scored.summaryNote} Visual ${Math.round(scored.breakdown.visualAndTraits * 100)}%, Text ${Math.round(scored.breakdown.semanticText * 100)}%, Zone ${Math.round(scored.breakdown.locationProximity * 100)}%).`;

    const llm = await callGeminiJson<GeminiRationaleResponse>({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
      systemInstruction:
        'You are the Spatio-Temporal Matcher Agent. Write a concise 1-2 sentence rationale explaining why the lost and found reports likely refer to the same item. Return ONLY JSON: {"rationale": "..."}.',
      prompt: JSON.stringify({
        confidence: scored.confidence,
        breakdown: scored.breakdown,
        lost: {
          title: lostReport.title,
          zone: lostReport.zoneId,
          time: lostReport.eventTime,
          traits: lostReport.traits
        },
        found: {
          title: foundReport.title,
          zone: foundReport.zoneId,
          time: foundReport.eventTime,
          traits: foundReport.traits
        }
      })
    });

    if (llm?.rationale && llm.rationale.trim().length > 10) {
      rationale = llm.rationale.trim();
      usedGemini = true;
    }

    createdMatches.push({
      id: createId('match'),
      lostReportId: lostReport.id,
      foundReportId: foundReport.id,
      confidence: scored.confidence,
      breakdown: scored.breakdown,
      rationale,
      status: 'suggested',
      createdAt: new Date().toISOString()
    });
  }

  return {
    createdMatches: createdMatches.sort((a, b) => b.confidence - a.confidence),
    stageOneCandidates: candidates.length,
    mode: usedGemini ? 'gemini' : 'deterministic-fallback',
    latencyMs: Math.max(1, Date.now() - start)
  };
}
