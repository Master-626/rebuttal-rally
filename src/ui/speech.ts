import type { Lang } from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechDictationSupported(): boolean {
  return getSpeechCtor() !== null;
}

export class DictationController {
  private recognition: SpeechRecognitionLike | null = null;
  private active = false;

  get isListening(): boolean {
    return this.active;
  }

  start(
    lang: Lang,
    onFinalChunk: (text: string) => void,
    onStop: () => void,
  ): boolean {
    const Ctor = getSpeechCtor();
    if (!Ctor) return false;
    this.stop();

    const rec = new Ctor();
    rec.lang = lang === 'zh-Hans' ? 'zh-CN' : 'en-US';
    rec.interimResults = false;
    rec.continuous = true;

    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        if (res && res.isFinal) {
          const text = res[0]?.transcript?.trim();
          if (text) onFinalChunk(text);
        }
      }
    };

    rec.onerror = () => {
      this.active = false;
      onStop();
    };
    rec.onend = () => {
      this.active = false;
      onStop();
    };

    this.recognition = rec;
    this.active = true;
    rec.start();
    return true;
  }

  stop(): void {
    if (this.recognition && this.active) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
    }
    this.active = false;
    this.recognition = null;
  }
}
