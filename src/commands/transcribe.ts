import {
  parseBackend,
  parseGatewayOptions,
  parseOptionalInteger,
  parseOptionalNumber,
  printJson,
  withClient,
  type GatewayOptions,
  type TranscribeRequestOptions,
  type TranscriptEvent,
} from "./gateway.js";

export interface TranscribeOptions extends GatewayOptions {
  audioCtx?: string;
  backend?: string;
  beamSize?: string;
  fallback?: boolean;
  freqThreshold?: string;
  json?: boolean;
  keepContext?: boolean;
  language?: string;
  maxTokens?: string;
  model?: string;
  polish?: boolean;
  polishModel?: string;
  prompt?: string;
  printSpecial?: boolean;
  threads?: string;
  tinydiarize?: boolean;
  translate?: boolean;
  vadThreshold?: string;
}

export async function transcribeCommand(file: string, options: TranscribeOptions): Promise<void> {
  const request = parseTranscribeRequest(file, options);
  await withClient(request, async (client) => {
    const renderer = createTranscriptRenderer(Boolean(options.json));
    for await (const event of client.transcribe(request)) {
      renderer.render(event);
    }
  });
}

function parseTranscribeRequest(file: string, options: TranscribeOptions): TranscribeRequestOptions {
  return {
    ...parseGatewayOptions(options),
    file,
    audioCtx: parseOptionalInteger(options.audioCtx, "--audio-ctx"),
    backend: parseBackend(options.backend ?? "auto"),
    beamSize: parseOptionalInteger(options.beamSize, "--beam-size"),
    fallback: options.fallback,
    freqThreshold: parseOptionalNumber(options.freqThreshold, "--freq-threshold"),
    keepContext: options.keepContext,
    language: options.language,
    maxTokens: parseOptionalInteger(options.maxTokens, "--max-tokens"),
    model: options.model,
    polish: options.polish,
    polishModel: options.polishModel,
    prompt: options.prompt,
    printSpecial: options.printSpecial,
    threads: parseOptionalInteger(options.threads, "--threads"),
    tinydiarize: options.tinydiarize,
    translate: options.translate,
    vadThreshold: parseOptionalNumber(options.vadThreshold, "--vad-threshold"),
  };
}

function createTranscriptRenderer(json: boolean): { render: (event: TranscriptEvent) => void } {
  let previewActive = false;

  const clearPreview = (): void => {
    if (!previewActive) {
      return;
    }

    process.stdout.write("\r\x1b[2K");
    previewActive = false;
  };

  return {
    render(event: TranscriptEvent): void {
      if (json) {
        printJson(event);
        return;
      }

      if (event.type === "preview") {
        process.stdout.write(`\r\x1b[2K${event.text}`);
        previewActive = true;
        return;
      }

      if (event.type === "final") {
        clearPreview();
        process.stdout.write(`${event.text}\n`);
        return;
      }

      if (event.type === "polished") {
        clearPreview();
        process.stdout.write(`${event.text}\n`);
        return;
      }

      if (event.type === "warning" || event.type === "error") {
        clearPreview();
        console.error(event.message);
      }
    },
  };
}
