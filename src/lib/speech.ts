import { spawn } from 'node:child_process';

import { LLMProviderError } from '../llm/errors.js';

export const SPEECH_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.1-flash-tts-preview',
] as const;

export const SPEECH_VOICES = [
  { id: 'Kore', gender: 'female', description: 'Firm' },
  { id: 'Zephyr', gender: 'female', description: 'Bright' },
  { id: 'Aoede', gender: 'female', description: 'Breezy' },
  { id: 'Leda', gender: 'female', description: 'Youthful' },
  { id: 'Puck', gender: 'male', description: 'Upbeat' },
  { id: 'Charon', gender: 'male', description: 'Informative' },
  { id: 'Orus', gender: 'male', description: 'Firm' },
  { id: 'Fenrir', gender: 'male', description: 'Excitable' },
] as const;

const voiceAliases = new Map([
  ['female', 'Kore'], ['male', 'Puck'],
  ['tts-female', 'Kore'], ['tts-male', 'Puck'],
  // The GoonersBot client selects a Kokoro voice ID by language.
  ['im_nicola', 'Charon'], ['am_michael', 'Puck'], ['em_alex', 'Orus'],
  ['if_sara', 'Kore'], ['af_heart', 'Zephyr'], ['ef_dora', 'Aoede'],
  ['alloy', 'Zephyr'], ['echo', 'Charon'], ['fable', 'Puck'],
  ['onyx', 'Orus'], ['nova', 'Leda'], ['shimmer', 'Aoede'],
]);

export const SPEECH_FORMATS = ['wav', 'opus', 'mp3', 'pcm'] as const;
export type SpeechFormat = typeof SPEECH_FORMATS[number];
export interface SpeechRequest {
  model: string;
  input: string;
  voice: string;
  format: SpeechFormat;
  speed: number;
}

export function parseSpeechRequest(body: unknown, defaultFormat: SpeechFormat = 'mp3'): SpeechRequest {
  const raw = (body ?? {}) as Record<string, unknown>;
  const input = typeof raw.input === 'string' ? raw.input.trim() : typeof raw.text === 'string' ? raw.text.trim() : '';
  if (!input || input.length > 4096) throw new Error('input must contain 1 to 4096 characters.');
  if (raw.model != null && typeof raw.model !== 'string') throw new Error('model must be a string.');
  if (raw.voice != null && typeof raw.voice !== 'string') throw new Error('voice must be a name.');
  if (raw.gender != null && raw.gender !== 'female' && raw.gender !== 'male') throw new Error('gender must be female or male.');
  const requestedVoice = String(raw.voice ?? raw.gender ?? 'Kore').trim().toLowerCase();
  const voice = voiceAliases.get(requestedVoice) ?? SPEECH_VOICES.find((entry) => entry.id.toLowerCase() === requestedVoice)?.id;
  if (!voice) throw new Error('Unknown voice. See GET /tts/voices for the supported names.');
  const format = String(raw.response_format ?? defaultFormat).toLowerCase();
  if (!SPEECH_FORMATS.some((value) => value === format)) throw new Error('response_format must be wav, opus, mp3 or pcm.');
  const speed = raw.speed ?? 1;
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0.25 || speed > 4) {
    throw new Error('speed must be a number from 0.25 to 4.');
  }
  return { model: String(raw.model ?? '').trim().toLowerCase().replace(/^models\//, ''), input, voice, format: format as SpeechFormat, speed };
}

export const MAX_SPEECH_BYTES = 16 * 1024 * 1024;
const SAMPLE_RATE = 24_000;

export function decodeSpeechWav(data: string, mimeType: string): Buffer {
  if (!data || data.length > Math.ceil(MAX_SPEECH_BYTES / 3) * 4) throw new Error('Invalid Gemini speech payload size.');
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > MAX_SPEECH_BYTES) throw new Error('Gemini speech payload is too large.');
  if (bytes.length > 44 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') return bytes;
  const type = mimeType.split(';', 1)[0].trim().toLowerCase();
  const rate = mimeType.match(/\brate=(\d+)/i)?.[1];
  const channels = mimeType.match(/\bchannels=(\d+)/i)?.[1];
  if (!['audio/l16', 'audio/pcm'].includes(type) || (rate && Number(rate) !== SAMPLE_RATE)
      || (channels && channels !== '1') || !bytes.length || bytes.length % 2 !== 0) {
    throw new Error('Unsupported Gemini speech encoding.');
  }
  // Legacy generateContent TTS returns little-endian 16-bit mono samples.
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + bytes.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(bytes.length, 40);
  return Buffer.concat([header, bytes]);
}

const encoders: Record<SpeechFormat, { mime: string; args: string[] }> = {
  wav: { mime: 'audio/wav', args: ['-c:a', 'pcm_s16le', '-f', 'wav'] },
  opus: { mime: 'audio/ogg', args: ['-c:a', 'libopus', '-b:a', '48k', '-application', 'voip', '-f', 'ogg'] },
  mp3: { mime: 'audio/mpeg', args: ['-c:a', 'libmp3lame', '-b:a', '64k', '-f', 'mp3'] },
  pcm: { mime: 'audio/pcm', args: ['-c:a', 'pcm_s16le', '-f', 's16le'] },
};

export function encodeSpeech(wav: Buffer, format: SpeechFormat, speed: number, encoder: string, signal: AbortSignal): Promise<{ bytes: Buffer; mime: string }> {
  const target = encoders[format];
  if (format === 'wav' && speed === 1) return Promise.resolve({ bytes: wav, mime: target.mime });
  const tempos: number[] = [];
  let remainder = speed;
  // Keep each atempo stage in [0.5, 2] so fast rates do not skip samples.
  while (remainder < 0.5) { tempos.push(0.5); remainder /= 0.5; }
  while (remainder > 2) { tempos.push(2); remainder /= 2; }
  if (remainder !== 1) tempos.push(remainder);
  const filter = tempos.length ? ['-af', tempos.map((value) => 'atempo=' + value).join(',')] : [];
  return new Promise((resolve, reject) => {
    const child = spawn(encoder, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'wav', '-i', 'pipe:0',
      '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), ...filter, ...target.args, 'pipe:1'],
      { signal, stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let length = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      length += chunk.length;
      if (length > MAX_SPEECH_BYTES) child.kill();
      else chunks.push(chunk);
    });
    child.stdin.on('error', () => { /* exit or spawn error supplies the request error */ });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code !== 0 || !length || length > MAX_SPEECH_BYTES) return reject(new Error('Speech audio conversion failed.'));
      resolve({ bytes: Buffer.concat(chunks, length), mime: target.mime });
    });
    child.stdin.end(wav);
  });
}

export class SpeechQueue {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly concurrency: number, private readonly maxQueued: number) {}

  snapshot() {
    return { active: this.active, queued: this.waiting.length, concurrency: this.concurrency, maxQueued: this.maxQueued };
  }

  async run<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (this.active < this.concurrency) {
      this.active++;
    } else {
      if (this.waiting.length >= this.maxQueued) {
        throw new LLMProviderError('speech_queue_full', 'gemini-api', 'The speech queue is full. Retry later.', { statusCode: 429 });
      }
      await new Promise<void>((resolve, reject) => {
        const start = () => { signal.removeEventListener('abort', cancel); resolve(); };
        const cancel = () => {
          const index = this.waiting.indexOf(start);
          if (index >= 0) this.waiting.splice(index, 1);
          reject(signal.reason);
        };
        this.waiting.push(start);
        signal.addEventListener('abort', cancel, { once: true });
      });
    }
    try {
      signal.throwIfAborted();
      return await work();
    } finally {
      const start = this.waiting.shift();
      if (start) start();
      else this.active--;
    }
  }
}
