import { callGeminiJson } from '../gemini.js';
import type { AppConfig } from '../config.js';
import { createId } from '../security.js';
import { tokenize } from '../../shared/matching.js';
import type { ItemReport, SubmitVerificationInput, VerificationChallenge } from '../../shared/schemas.js';
import type { ServerVerificationSession } from '../store.js';

const MAX_ATTEMPTS = 3;

interface GeminiChallengeResponse {
  questions?: Array<{ prompt: string; expectedFact: string; kind?: 'hidden-fact' | 'decoy-check' }>;
}

interface GeminiGradeResponse {
  passed?: boolean;
  score?: number;
  feedback?: string;
}

export function toPublicChallenge(session: ServerVerificationSession): VerificationChallenge {
  return {
    matchId: session.matchId,
    attemptsUsed: session.attemptsUsed,
    maxAttempts: session.maxAttempts,
    locked: session.locked,
    awaitingApproval: session.awaitingApproval,
    verified: session.verified,
    questions: session.questions.map(({ id, prompt, kind }) => ({ id, prompt, kind })),
    submittedAnswers: session.submittedAnswers,
    lastEvaluationSummary: session.lastEvaluationSummary
  };
}

function buildDeterministicChallenge(
  matchId: string,
  foundReport: ItemReport
): ServerVerificationSession {
  const facts = foundReport.traits.privateVerificationFacts;
  const questions: ServerVerificationSession['questions'] = [];

  if (facts[0]) {
    questions.push({
      id: createId('q'),
      prompt: `What distinctive mark, sticker, engraving, or detail is present on this ${foundReport.category.replace('-', ' ')}?`,
      kind: 'hidden-fact',
      expectedFact: facts[0],
      expectedKeywords: tokenize(facts[0])
    });
  }

  if (facts[1]) {
    questions.push({
      id: createId('q'),
      prompt: 'Describe an additional secondary detail (inside compartment, back label, clip, or accessory) on the found item.',
      kind: 'hidden-fact',
      expectedFact: facts[1],
      expectedKeywords: tokenize(facts[1])
    });
  } else {
    questions.push({
      id: createId('q'),
      prompt: 'What is the primary color and brand/model of the item you lost?',
      kind: 'hidden-fact',
      expectedFact: `${foundReport.traits.colors.join(' ')} ${foundReport.traits.brandOrModel ?? foundReport.title}`,
      expectedKeywords: tokenize(
        `${foundReport.traits.colors.join(' ')} ${foundReport.traits.brandOrModel ?? ''} ${foundReport.title}`
      )
    });
  }

  // Subtle decoy/consistency check: claimant should accurately confirm where/when or reject non-existent traits
  questions.push({
    id: createId('q'),
    prompt: `Which campus building or area were you near around the time it went missing (and mention any unique contents or markings)?`,
    kind: 'decoy-check',
    expectedFact: `${foundReport.zoneId} ${foundReport.locationNote} ${facts.join(' ')}`,
    expectedKeywords: tokenize(`${foundReport.zoneId.replace('-', ' ')} ${foundReport.locationNote} ${facts.join(' ')}`)
  });

  return {
    matchId,
    attemptsUsed: 0,
    maxAttempts: MAX_ATTEMPTS,
    locked: false,
    awaitingApproval: false,
    verified: false,
    questions
  };
}

export async function generateChallengeSession(
  matchId: string,
  lostReport: ItemReport,
  foundReport: ItemReport,
  config: AppConfig
): Promise<{
  session: ServerVerificationSession;
  mode: 'gemini' | 'deterministic-fallback';
  latencyMs: number;
}> {
  const start = Date.now();
  const fallback = buildDeterministicChallenge(matchId, foundReport);

  const gemini = await callGeminiJson<GeminiChallengeResponse>({
    apiKey: config.geminiApiKey,
    model: config.geminiModel,
    systemInstruction:
      'You are the Ownership Challenger Agent. Generate 3 concise verification questions to confirm true ownership of a found item WITHOUT leaking the hidden answers in the question text. Include 2 hidden-fact questions and 1 decoy-check question. Return ONLY JSON: {"questions":[{"prompt":"...","expectedFact":"...","kind":"hidden-fact|decoy-check"}]}.',
    prompt: JSON.stringify({
      foundTitle: foundReport.title,
      foundTraits: foundReport.traits,
      foundZone: foundReport.zoneId,
      lostSummary: lostReport.redactedDescription
    })
  });

  if (!gemini?.questions || gemini.questions.length < 2) {
    return {
      session: fallback,
      mode: 'deterministic-fallback',
      latencyMs: Math.max(1, Date.now() - start)
    };
  }

  const questions: ServerVerificationSession['questions'] = gemini.questions
    .slice(0, 3)
    .map((q, idx) => ({
      id: createId('q'),
      prompt: q.prompt,
      kind: q.kind === 'decoy-check' || idx === 2 ? 'decoy-check' : 'hidden-fact',
      expectedFact: q.expectedFact,
      expectedKeywords: tokenize(q.expectedFact)
    }));

  return {
    session: {
      matchId,
      attemptsUsed: 0,
      maxAttempts: MAX_ATTEMPTS,
      locked: false,
      awaitingApproval: false,
      verified: false,
      questions
    },
    mode: 'gemini',
    latencyMs: Math.max(1, Date.now() - start)
  };
}

function gradeDeterministic(
  session: ServerVerificationSession,
  submission: SubmitVerificationInput
): { passed: boolean; feedback: string } {
  let matchedQuestions = 0;

  for (const question of session.questions) {
    const userAnswer = submission.answers.find((a) => a.questionId === question.id)?.answer ?? '';
    const answerTokens = new Set(tokenize(userAnswer));
    if (answerTokens.size === 0) continue;

    const hits = question.expectedKeywords.filter((kw) => answerTokens.has(kw));
    const ratio =
      question.expectedKeywords.length === 0
        ? 0
        : hits.length / Math.min(3, question.expectedKeywords.length);

    if (hits.length >= 1 && ratio >= 0.34) {
      matchedQuestions += 1;
    }
  }

  const required = Math.max(2, Math.ceil(session.questions.length * 0.66));
  const passed = matchedQuestions >= required;
  return {
    passed,
    feedback: passed
      ? `Ownership verified (${matchedQuestions}/${session.questions.length} hidden checks confirmed).`
      : `Verification failed (${matchedQuestions}/${session.questions.length} checks matched). Please verify exact stickers, markings, or contents.`
  };
}

export async function evaluateChallengeAnswers(
  session: ServerVerificationSession,
  submission: SubmitVerificationInput,
  config: AppConfig
): Promise<{
  passed: boolean;
  feedback: string;
  mode: 'gemini' | 'deterministic-fallback';
  latencyMs: number;
}> {
  const start = Date.now();
  const det = gradeDeterministic(session, submission);

  const gemini = await callGeminiJson<GeminiGradeResponse>({
    apiKey: config.geminiApiKey,
    model: config.geminiModel,
    systemInstruction:
      'You are the Ownership Challenger Grader. Compare the claimant answers against hidden ground-truth facts. Accept valid synonyms/paraphrases; reject vague guesses or contradictions. Return ONLY JSON: {"passed": boolean, "score": 0..1, "feedback": "1-sentence non-leaking summary"}.',
    prompt: JSON.stringify({
      claimantName: submission.claimantName,
      pairs: session.questions.map((q) => ({
        question: q.prompt,
        groundTruth: q.expectedFact,
        claimantAnswer: submission.answers.find((a) => a.questionId === q.id)?.answer ?? ''
      }))
    })
  });

  if (typeof gemini?.passed === 'boolean' && typeof gemini.feedback === 'string') {
    return {
      passed: gemini.passed,
      feedback: gemini.feedback.trim(),
      mode: 'gemini',
      latencyMs: Math.max(1, Date.now() - start)
    };
  }

  return {
    passed: det.passed,
    feedback: det.feedback,
    mode: 'deterministic-fallback',
    latencyMs: Math.max(1, Date.now() - start)
  };
}
