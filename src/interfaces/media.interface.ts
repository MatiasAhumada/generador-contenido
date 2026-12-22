import type { SpeechModel } from "@/schemas/speech.schema";
import type { Synthesis } from "@/server/domain/pcm";
import type { ClipResolution, VideoQuote, VideoStatus } from "@/server/providers/openrouter-video";
import type { ReferenceImageQuoteResult } from "@/server/providers/reference-image";

export interface ImageRequest {
  studio: string;
  prompt: string;
  aspect: string;
  options: {
    modelo_openrouter: string;
    resolution: string;
  };
  references: Buffer[];
  signal: AbortSignal;
  expectedUsd?: string | null;
  provider?: string;
}

export interface ImageCapability {
  image(input: ImageRequest): Promise<{ bytes: Buffer; cost?: string }>;
}

export interface SpeechCapability {
  voices(model: SpeechModel, signal?: AbortSignal): Promise<string[]>;
  synthesize(studio: string, input: { text: string; model: SpeechModel; voice: string }, signal: AbortSignal): Promise<Synthesis>;
}

export interface QuoteTransport {
  image(studio: string, model: string, signal: AbortSignal, references?: number): Promise<ReferenceImageQuoteResult>;
  video(studio: string, signal: AbortSignal, resolution?: ClipResolution): Promise<{
    quote: VideoQuote | null; model: string; missing: string[]; reason: string;
  }>;
}

export interface VideoCapability {
  capabilities?: QuoteTransport["video"];
  quote(studio: string, signal: AbortSignal, resolution?: ClipResolution): Promise<VideoQuote | null>;
  submit(studio: string, quote: VideoQuote, prompt: string, frame: Buffer, operation: string, signal: AbortSignal): Promise<VideoStatus>;
  poll(studio: string, url: string, signal: AbortSignal): Promise<VideoStatus>;
  download(studio: string, url: string, signal: AbortSignal): Promise<Buffer>;
}
