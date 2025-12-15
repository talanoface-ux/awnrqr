import { GoogleGenAI, Modality } from "@google/genai";
import { VoiceName } from "../types";
import { base64ToUint8Array, pcmToWav, wavsToCombinedWav } from "../utils/audioUtils";
import { splitTextSmartly } from "../utils/textUtils";

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// --- API Key Management ---

const STORAGE_KEY = 'gemini_api_keys';

export const setApiKeys = (keys: string[]) => {
  if (keys.length > 0) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } else {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('gemini_api_key'); // Cleanup old key
  }
};

export const getApiKeys = (): string[] => {
  // Try new format first
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (e) {
      console.warn("Failed to parse API keys", e);
    }
  }

  // Fallback to legacy single key
  const legacyKey = localStorage.getItem('gemini_api_key');
  if (legacyKey) return [legacyKey];

  // Fallback to env
  const envKey = process.env.API_KEY;
  if (envKey) return [envKey];

  return [];
};

// Helper to get a client with a specific key
const getAiClient = (specificKey?: string) => {
  let apiKey = specificKey;
  
  if (!apiKey) {
    const keys = getApiKeys();
    if (keys.length === 0) {
       throw new Error("No API Key found. Please add keys in settings.");
    }
    apiKey = keys[0]; // Default to first key
  }

  return new GoogleGenAI({ apiKey });
};

// --- Generation Logic ---

// Single chunk generation
// Modified to accept an optional apiKey override for rotation logic
export const generateSpeech = async (
  text: string, 
  voice: VoiceName, 
  styleInstructions?: string,
  apiKeyOverride?: string
): Promise<{ audioBlob: Blob; duration: number }> => {
  let attempts = 0;
  const maxAttempts = 3; // Lower attempts here because long-form handles its own rotation

  while (attempts < maxAttempts) {
    try {
      const ai = getAiClient(apiKeyOverride);
      const finalPrompt = styleInstructions 
        ? `${styleInstructions}\n\n${text}`
        : text;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: finalPrompt }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      });

      const candidate = response.candidates?.[0];

      if (!candidate) {
        throw new Error("No candidates returned. Safety settings may have blocked the request.");
      }

      const audioPart = candidate.content?.parts?.find(
        (part) => part.inlineData && part.inlineData.data
      );

      const base64Audio = audioPart?.inlineData?.data;

      if (!base64Audio) {
        const textPart = candidate.content?.parts?.find((part) => part.text);
        if (textPart?.text) {
          throw new Error(`Model refused: "${textPart.text.substring(0, 100)}..."`);
        }
        throw new Error("No audio data returned from the model.");
      }

      const pcmData = base64ToUint8Array(base64Audio);
      const audioBlob = pcmToWav(pcmData, 24000);
      const numSamples = pcmData.length / 2;
      const duration = numSamples / 24000;

      return { audioBlob, duration };
    } catch (error: any) {
      const errorStr = JSON.stringify(error);
      const errorMessage = error.message || '';

      const isRateLimit = 
        errorMessage.includes("429") || 
        error.status === 429 ||
        errorStr.includes("RESOURCE_EXHAUSTED");

      const isServerHubbub = 
        errorMessage.includes("503") || 
        errorMessage.includes("500") || 
        error.status === 503 || 
        error.status === 500;

      // If it's a rate limit, we usually want to fail fast inside this function 
      // so the parent (LongSpeech) can rotate the key immediately. 
      // However, for single generation (not long form), we might want a small backoff.
      if (isServerHubbub && attempts < maxAttempts - 1) {
        attempts++;
        await delay(1000 * Math.pow(2, attempts));
        continue;
      }
      
      // For Rate Limits, strictly throw so the rotation logic can catch it
      throw error;
    }
  }
  throw new Error("Failed after multiple attempts.");
};

// Long form generation - SERIAL PROCESSING WITH KEY ROTATION
export const generateLongSpeech = async (
  text: string,
  voice: VoiceName,
  styleInstructions: string,
  onProgress: (current: number, total: number) => void
): Promise<{ audioBlob: Blob; duration: number }> => {
  
  const chunks = splitTextSmartly(text); 
  const totalChunks = chunks.length;
  const allKeys = getApiKeys();

  if (allKeys.length === 0) throw new Error("Please add at least one API Key.");
  if (totalChunks === 0) throw new Error("Text is empty or could not be split.");
  
  console.log(`Starting long form generation. Chunks: ${totalChunks}. Available Keys: ${allKeys.length}`);

  const results: Blob[] = [];
  
  // Index of the currently active key
  let currentKeyIndex = 0;

  for (let i = 0; i < totalChunks; i++) {
    let chunkSuccess = false;
    
    // Retry loop for the current chunk (trying different keys if needed)
    while (!chunkSuccess) {
      try {
        const currentKey = allKeys[currentKeyIndex];
        
        // Try generating with current key
        const result = await generateSpeech(chunks[i], voice, styleInstructions, currentKey);
        results.push(result.audioBlob);
        chunkSuccess = true;
        
        onProgress(i + 1, totalChunks);

        // Success! Small delay to be polite to the API
        if (i < totalChunks - 1) {
          await delay(2000); 
        }

      } catch (err: any) {
        const errorStr = JSON.stringify(err);
        const isRateLimit = 
          err.message?.includes("429") || 
          err.status === 429 || 
          errorStr.includes("RESOURCE_EXHAUSTED");

        if (isRateLimit || err.message?.includes("Quota")) {
          // KEY ROTATION LOGIC
          console.warn(`Key ${currentKeyIndex + 1} exhausted. Switching keys...`);
          
          currentKeyIndex++; // Move to next key
          
          if (currentKeyIndex >= allKeys.length) {
            // No more keys left
            throw new Error(`All ${allKeys.length} API keys have been exhausted. Please add more keys or wait.`);
          }
          
          console.log(`Switched to Key ${currentKeyIndex + 1}. Retrying chunk ${i + 1}...`);
          // Loop will continue with new key index
          
        } else {
          // Use standard retry for non-quota errors (500s are handled inside generateSpeech to some extent, 
          // but if it bubble up here, we might want to retry with same key or fail)
          console.error(`Error in chunk ${i} with key ${currentKeyIndex}:`, err);
          throw new Error(`Generation failed at part ${i + 1}. Error: ${err.message}`);
        }
      }
    }
  }

  const merged = await wavsToCombinedWav(results);
  return { audioBlob: merged.blob, duration: merged.duration };
};

// Legacy support for single set (redirects to setApiKeys)
export const setCustomApiKey = (key: string) => {
    setApiKeys(key ? [key] : []);
};

export const getCustomApiKey = () => {
    const keys = getApiKeys();
    return keys.length > 0 ? keys[0] : '';
}