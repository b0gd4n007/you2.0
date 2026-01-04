// src/services/openaiTranscribe.js
// Minimal OpenAI Speech-to-Text (voice-to-text) helper.
// Uses /v1/audio/transcriptions.

const TRANSCRIBE_URL = 'https://api.openai.com/v1/audio/transcriptions';

// NOTE: This project already hardcodes an OpenAI key in services/AImagic.js.
// To keep behaviour consistent (and because you're prototyping), we mirror it here.
// Replace with your own key or load it from env/secure storage later.
const API_KEY = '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';

// Use the newer small transcribe model (fast/cheap). If it ever changes, swap to whisper-1.
const MODEL = 'gpt-4o-mini-transcribe';

export async function transcribeAudioUri(uri) {
  if (!uri) return '';
  if (!API_KEY || API_KEY === 'YOUR_OPENAI_KEY_HERE') return '';

  const form = new FormData();
  form.append('model', MODEL);
  form.append('file', {
    uri,
    name: 'voice.m4a',
    type: 'audio/m4a',
  });

  const res = await fetch(TRANSCRIBE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      // IMPORTANT: do NOT set Content-Type for multipart; RN sets boundary.
    },
    body: form,
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    console.log('[openaiTranscribe] HTTP', res.status, txt);
    return '';
  }

  const data = await res.json().catch(() => null);
  const text = (data?.text || '').trim();
  return text;
}
