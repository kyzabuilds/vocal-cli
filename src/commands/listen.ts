import {
  parseBackend,
  parseGatewayOptions,
  parseOptionalInteger,
  parseOptionalNumber,
  printJson,
  withClient,
  type ListenRequestOptions,
  type TranscriptEvent,
} from "./gateway.js";

export interface ListenOptions {
  audioCtx?: string;
  autostart?: boolean;
  backend?: string;
  beamSize?: string;
  capture?: string;
  fallback?: boolean;
  freqThreshold?: string;
  gateway?: string;
  json?: boolean;
  keep?: string;
  keepContext?: boolean;
  language?: string;
  length?: string;
  lowLatency?: boolean;
  maxTokens?: string;
  model?: string;
  polish?: boolean;
  polishModel?: string;
  prompt?: string;
  printSpecial?: boolean;
  saveAudio?: boolean;
  step?: string;
  threads?: string;
  tinydiarize?: boolean;
  translate?: boolean;
  vadThreshold?: string;
}

const clearCurrentLine = "\r\x1b[2K";

export async function listenCommand(options: ListenOptions): Promise<void> {
  const request = parseListenRequest(options);
  await withClient(request, async (client) => {
    const session = client.listen(request);
    const detachTerminal = options.json ? () => undefined : attachTerminalControls(session);
    const renderer = createListenRenderer(Boolean(options.json));
    try {
      for await (const event of session) {
        renderer.render(event);
      }
    } finally {
      detachTerminal();
      renderer.finish();
      await session.stop?.();
    }
  });
}

function parseListenRequest(options: ListenOptions): ListenRequestOptions {
  return {
    ...parseGatewayOptions(options),
    audioCtx: parseOptionalInteger(options.audioCtx, "--audio-ctx"),
    backend: parseBackend(options.backend ?? "auto"),
    beamSize: parseOptionalInteger(options.beamSize, "--beam-size"),
    capture: options.capture,
    fallback: options.fallback,
    freqThreshold: parseOptionalNumber(options.freqThreshold, "--freq-threshold"),
    keep: parseOptionalInteger(options.keep, "--keep"),
    keepContext: options.keepContext,
    language: options.language,
    length: parseOptionalInteger(options.length, "--length"),
    lowLatency: options.lowLatency,
    maxTokens: parseOptionalInteger(options.maxTokens, "--max-tokens"),
    model: options.model,
    polish: options.polish ? { enabled: true, mode: "manual", model: options.polishModel } : undefined,
    prompt: options.prompt,
    printSpecial: options.printSpecial,
    saveAudio: options.saveAudio,
    step: parseOptionalInteger(options.step, "--step"),
    threads: parseOptionalInteger(options.threads, "--threads"),
    tinydiarize: options.tinydiarize,
    translate: options.translate,
    vadThreshold: parseOptionalNumber(options.vadThreshold, "--vad-threshold"),
  };
}

function createListenRenderer(json: boolean): { render: (event: TranscriptEvent) => void; finish: () => void } {
  let previewActive = false;

  const clearPreview = (): void => {
    if (!previewActive) {
      return;
    }

    process.stdout.write(clearCurrentLine);
    previewActive = false;
  };

  return {
    render(event: TranscriptEvent): void {
      if (json) {
        printJson(event);
        return;
      }

      if (event.type === "preview") {
        process.stdout.write(`${clearCurrentLine}${event.text}`);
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
        process.stdout.write(`polished: ${event.text}\n`);
        return;
      }

      if (event.type === "warning" || event.type === "error" || event.type === "info") {
        clearPreview();
        console.error(event.message);
      }
    },

    finish(): void {
      clearPreview();
    },
  };
}

function attachTerminalControls(session: { stop?: () => Promise<void> | void; requestPolishAndStop?: () => Promise<void> | void }): () => void {
  const stdin = process.stdin;
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    return () => undefined;
  }

  const wasRaw = stdin.isRaw;
  const wasPaused = stdin.isPaused();
  let disposed = false;
  let polishRequested = false;

  const cleanup = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    stdin.off("data", onData);
    if (!wasRaw) {
      stdin.setRawMode(false);
    }
    if (wasPaused) {
      stdin.pause();
    }
  };

  const onData = (chunk: Buffer): void => {
    if (chunk.includes(0x1b)) {
      if (polishRequested) {
        return;
      }

      polishRequested = true;
      void (session.requestPolishAndStop?.() ?? session.stop?.());
      return;
    }

    if (chunk.includes(0x03)) {
      cleanup();
      void session.stop?.();
    }
  };

  stdin.setRawMode(true);
  stdin.resume();
  stdin.on("data", onData);
  return cleanup;
}
