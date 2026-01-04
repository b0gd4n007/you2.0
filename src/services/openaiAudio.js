import * as FileSystem from 'expo-file-system';
import { Buffer } from 'buffer';

const OPENAI_BASE_URL = 'https://api.openai.com/v1';

function assertKey(apiKey) {
  const k = String(apiKey || '').trim();
  if (!k) throw new Error('Missing OpenAI API key (settings.openaiApiKey)');
  return k;
}

export async function transcribeAudioFile({ apiKey, uri, model = 'gpt-4o-mini-transcribe' }) {
  const key = assertKey(apiKey);
  if (!uri) throw new Error('Missing audio uri');

  const form = new FormData();
  form.append('model', model);
  // Expo recordings are typically .m4a; many servers accept audio/mp4.
  form.append('file', {
    uri,
    name: 'speech.m4a',
    type: 'audio/mp4',
  });

  const res = await fetch(`${OPENAI_BASE_URL}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      // NOTE: do NOT set Content-Type manually for FormData.
    },
    body: form,
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Transcription failed (${res.status}): ${txt}`);
  }

  const data = await res.json();
  return (data?.text || '').trim();
}

export async function createSpeechFile({
  apiKey,
  text,
  model = 'gpt-4o-mini-tts',
  voice = 'alloy',
  filename = `tts_${Date.now()}.mp3`,
}) {
  const key = assertKey(apiKey);
  const input = String(text || '').trim();
  if (!input) throw new Error('Missing TTS text');

  const res = await fetch(`${OPENAI_BASE_URL}/audio/speech`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input,
      voice,
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`TTS failed (${res.status}): ${txt}`);
  }

  const arrayBuffer = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString('base64');
  const outPath = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${filename}`;

  await FileSystem.writeAsStringAsync(outPath, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  return outPath;
}
