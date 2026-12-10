import { GoogleGenAI } from '@google/genai';

export interface GeminiTextOptions {
  apiKey: string;
  model: string;
  systemInstruction: string;
  prompt: string;
  imageDataUrl?: string;
  timeoutMs?: number;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    data: match[2]
  };
}

/**
 * Invokes Gemini with JSON output expectation and strict timeout guard.
 * Returns null if API key is missing, image format is unsupported by vision API, or request fails.
 */
export async function callGeminiJson<T>(options: GeminiTextOptions): Promise<T | null> {
  if (!options.apiKey) return null;

  const client = new GoogleGenAI({ apiKey: options.apiKey });
  const timeoutMs = options.timeoutMs ?? 9000;

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: options.prompt }];

  if (options.imageDataUrl) {
    const parsed = parseDataUrl(options.imageDataUrl);
    if (parsed) {
      parts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.data
        }
      });
    }
  }

  try {
    const resultPromise = client.models.generateContent({
      model: options.model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: options.systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0.2
      }
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Gemini request timed out')), timeoutMs)
    );

    const response = await Promise.race([resultPromise, timeoutPromise]);
    const text = response.text;
    if (!text) return null;

    const cleaned = text
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '');

    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}
