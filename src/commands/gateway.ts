import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  ConnectVocalGatewayOptions,
  VocalClientTranscriptEvent,
  VocalCompatibilityClient,
  VocalServiceConfigInput,
} from "vocal-lib";

export type VocalBackend = "auto" | "cpu" | "vulkan" | "hip";

export interface GatewayOptions extends ConnectVocalGatewayOptions {}

export interface CommonRequestOptions extends GatewayOptions {
  audioCtx?: number;
  backend?: VocalBackend;
  beamSize?: number;
  fallback?: boolean;
  freqThreshold?: number;
  keepContext?: boolean;
  language?: string;
  maxTokens?: number;
  model?: string;
  polish?: boolean | {
    enabled?: boolean;
    mode?: "manual" | "live";
    model?: string;
  };
  polishModel?: string;
  prompt?: string;
  printSpecial?: boolean;
  threads?: number;
  tinydiarize?: boolean;
  translate?: boolean;
  vadThreshold?: number;
}

export interface ListenRequestOptions extends CommonRequestOptions {
  capture?: string;
  keep?: number;
  length?: number;
  lowLatency?: boolean;
  saveAudio?: boolean;
  step?: number;
}

export interface TranscribeRequestOptions extends CommonRequestOptions {
  file: string;
}

export type TranscriptEvent = VocalClientTranscriptEvent;

export interface DoctorCheck {
  label: string;
  ok: boolean;
  detail: string;
  hint?: string;
}

export interface DoctorResult {
  checks: DoctorCheck[];
  nextStep?: string;
}

export interface ModelInfo {
  name?: string;
  path?: string;
  size?: string;
  language?: string;
  fileNames?: string[];
  notes?: string;
}

export interface ModelsResult {
  modelsDir?: string;
  local: ModelInfo[];
  recommended: ModelInfo[];
  supportedExtensions?: string[];
}

export type VocalClient = VocalCompatibilityClient;

type VocalLibModule = {
  connectVocalClient?: (options?: GatewayOptions) => VocalClient | Promise<VocalClient>;
  createVocalClient?: (options?: GatewayOptions) => VocalClient | Promise<VocalClient>;
};

export async function createClient(options: GatewayOptions): Promise<VocalClient> {
  let mod: VocalLibModule;
  try {
    mod = await import("vocal-lib") as VocalLibModule;
  } catch (error) {
    throw new Error(formatMissingLibraryError(error));
  }

  const factory = mod.connectVocalClient ?? mod.createVocalClient;
  if (!factory) {
    throw new Error(
      [
        "vocal-lib does not expose connectVocalClient(options).",
        "Reinstall vocal-cli's file dependency after building vocal-lib.",
      ].join("\n"),
    );
  }

  return await factory(options);
}

export async function withClient<T>(options: GatewayOptions, callback: (client: VocalClient) => Promise<T>): Promise<T> {
  const client = await createClient(options);
  const detachSignals = attachProcessCleanup(client);
  try {
    return await callback(client);
  } finally {
    detachSignals();
    await (client.disconnect?.() ?? client.close?.());
  }
}

function attachProcessCleanup(client: VocalClient): () => void {
  let cleaningUp = false;
  const cleanup = async (exitCode: number): Promise<void> => {
    if (cleaningUp) {
      return;
    }
    cleaningUp = true;
    await (client.disconnect?.() ?? client.close?.()).catch(() => undefined);
    process.exit(exitCode);
  };
  const onSigint = () => void cleanup(130);
  const onSigterm = () => void cleanup(143);

  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);
  return () => {
    process.off("SIGINT", onSigint);
    process.off("SIGTERM", onSigterm);
  };
}

export function parseGatewayOptions(options: { gateway?: string; autostart?: boolean }): GatewayOptions {
  const serviceConfig = defaultServiceConfig();
  return {
    ...(options.gateway ? { gateway: options.gateway } : {}),
    autostart: options.autostart !== false,
    ...(serviceConfig ? { serviceConfig } : {}),
  };
}

export function parseBackend(value: string | undefined): VocalBackend | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === "auto" || value === "cpu" || value === "vulkan" || value === "hip") {
    return value;
  }

  throw new Error(`Unsupported backend "${value}". Use auto, cpu, vulkan, or hip.`);
}

export function parseOptionalInteger(value: string | undefined, label: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || String(parsed) !== value.trim()) {
    throw new Error(`${label} must be an integer.`);
  }

  return parsed;
}

export function parseOptionalNumber(value: string | undefined, label: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a number.`);
  }

  return parsed;
}

export function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

export function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function formatMissingLibraryError(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return [
    "Unable to load vocal-lib.",
    "Run pnpm install from vocal-cli after vocal-lib exposes its public gateway client package.",
    `Detail: ${detail}`,
  ].join("\n");
}

function defaultServiceConfig(): VocalServiceConfigInput | undefined {
  const envRoot = cleanEnv(process.env.VOCAL_ROOT_DIR);
  if (envRoot) {
    return { paths: { rootDir: envRoot } };
  }

  const cliRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const siblingVocalLibRoot = resolve(cliRoot, "../vocal-lib");
  if (existsSync(resolve(siblingVocalLibRoot, "package.json"))) {
    return { paths: { rootDir: siblingVocalLibRoot } };
  }

  return undefined;
}

function cleanEnv(value: string | undefined): string | undefined {
  const cleaned = value?.trim();
  return cleaned && cleaned.length > 0 ? cleaned : undefined;
}
