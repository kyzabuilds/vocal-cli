#!/usr/bin/env node
import { Command } from "commander";
import { doctorCommand, type DoctorOptions } from "./commands/doctor.js";
import { listenCommand, type ListenOptions } from "./commands/listen.js";
import { modelsCommand, type ModelsOptions } from "./commands/models.js";
import { transcribeCommand, type TranscribeOptions } from "./commands/transcribe.js";
import { createClient, formatError, parseGatewayOptions } from "./commands/gateway.js";

const program = new Command();

program
  .name("vocal")
  .description("Consumer CLI for the Vocal gateway.")
  .version("0.1.0")
  .showHelpAfterError();

addGatewayOptions(program.command("doctor").description("Inspect local Vocal gateway, model, audio, and backend prerequisites."))
  .option("--json", "Print machine-readable diagnostics.")
  .action((options: Command | DoctorOptions) => run(() => doctorCommand(readOptions<DoctorOptions>(options)))());

addGatewayOptions(program.command("models").description("List available local models and recommended starter models."))
  .option("--json", "Print machine-readable model data.")
  .action((options: Command | ModelsOptions) => run(() => modelsCommand(readOptions<ModelsOptions>(options)))());

addTranscribeOptions(
  addGatewayOptions(
    program
      .command("transcribe")
      .description("Transcribe an audio file through the Vocal gateway.")
      .argument("<file>", "Audio file to transcribe."),
  ),
).action((file: string, options: Command | TranscribeOptions) =>
  run(() => transcribeCommand(file, readOptions<TranscribeOptions>(options)))(),
);

addListenOptions(
  addGatewayOptions(program.command("listen").description("Start live microphone transcription through the Vocal gateway.")),
).action((options: Command | ListenOptions) => run(() => listenCommand(readOptions<ListenOptions>(options)))());

addGatewayOptions(program.command("gateway").description("Inspect or manage the local Vocal gateway."))
  .argument("[action]", "Action: status, start, or stop.", "status")
  .option("--json", "Print machine-readable gateway data.")
  .action((action: string, options: Command | { gateway?: string; autostart?: boolean; json?: boolean }) =>
    run(() => gatewayCommand(action, readOptions(options)))(),
  );

program.parseAsync(normalizeArgv(process.argv)).catch((error: unknown) => {
  process.exitCode = 1;
  console.error(formatError(error));
});

function addGatewayOptions(command: Command): Command {
  return command
    .option("--gateway <path-or-url>", "Override the Vocal gateway IPC endpoint.")
    .option("--no-autostart", "Fail instead of launching a missing local gateway.");
}

function addTranscribeOptions(command: Command): Command {
  return addSharedRecognitionOptions(command)
    .option("--polish", "Request asynchronous transcript polishing from the gateway.")
    .option("--polish-model <slug>", "Model slug for transcript polishing.")
    .option("--json", "Print newline-delimited JSON transcript events.");
}

function addListenOptions(command: Command): Command {
  return addSharedRecognitionOptions(command)
    .option("-c, --capture <id>", "Capture device ID. Use -1 for the default device.")
    .option("--low-latency", "Request the gateway's low-latency live words preset.")
    .option("--step <ms>", "Audio step size in milliseconds.")
    .option("--length <ms>", "Audio window length in milliseconds.")
    .option("--keep <ms>", "Audio from the previous step to keep in milliseconds.")
    .option("--save-audio", "Ask the gateway to save recorded microphone audio.")
    .option("--polish", "Emit raw transcript immediately; press Esc to polish the full current transcript.")
    .option("--polish-model <slug>", "Model slug for transcript polishing.")
    .option("--json", "Print newline-delimited JSON transcript events.");
}

function addSharedRecognitionOptions(command: Command): Command {
  return command
    .option("-m, --model <path>", "Path to a local model.")
    .option("-b, --backend <backend>", "Backend preference: auto, cpu, vulkan, or hip.", "auto")
    .option("-l, --language <code>", "Spoken language code, or auto.")
    .option("-t, --threads <count>", "Number of CPU threads.")
    .option("--max-tokens <count>", "Maximum tokens per audio chunk.")
    .option("--audio-ctx <count>", "Audio context size, where 0 means all.")
    .option("--beam-size <count>", "Beam size for beam search.")
    .option("--vad-threshold <value>", "Voice activity detection threshold.")
    .option("--freq-threshold <value>", "High-pass frequency cutoff.")
    .option("--translate", "Translate the source language to English.")
    .option("--no-fallback", "Disable temperature fallback while decoding.")
    .option("--print-special", "Print special tokens.")
    .option("--keep-context", "Keep prompt context between chunks.")
    .option("--prompt <text>", "Initial Whisper decoder prompt for vocabulary, names, and formatting hints.")
    .option("--tinydiarize", "Enable tinydiarize for compatible models.");
}

async function gatewayCommand(action: string, options: { gateway?: string; autostart?: boolean; json?: boolean }): Promise<void> {
  const gatewayOptions = parseGatewayOptions(options);
  const client = await createClient({
    ...gatewayOptions,
    autostart: action === "start",
  });
  try {
    const gateway = client.gateway;
    const method = action === "status" ? gateway?.status : action === "start" ? gateway?.start : action === "stop" ? gateway?.stop : undefined;
    if (!method) {
      throw new Error("vocal-lib does not expose gateway status/start/stop helpers.");
    }

    const result = await method(gatewayOptions);
    if (options.json) {
      process.stdout.write(`${JSON.stringify(result)}\n`);
      return;
    }

    console.log(typeof result === "string" ? result : JSON.stringify(result, null, 2));
  } finally {
    await (client.disconnect?.() ?? client.close?.());
  }
}

function run(action: () => Promise<void>): () => Promise<void> {
  return async () => {
    try {
      await action();
    } catch (error) {
      process.exitCode = 1;
      console.error(formatError(error));
    }
  };
}

function readOptions<T>(value: Command | T): T {
  if (value instanceof Command) {
    return value.opts() as T;
  }

  return value;
}

function normalizeArgv(argv: string[]): string[] {
  const prefix = argv.slice(0, 2);
  const rawArgs = argv.slice(2);
  const args = rawArgs[0] === "--" ? rawArgs.slice(1) : rawArgs;
  const first = args[0];

  if (first === undefined) {
    return [...prefix, "listen"];
  }

  if (first === "--help" || first === "-h" || first === "--version" || first === "-V") {
    return [...prefix, ...args];
  }

  if (first.startsWith("-")) {
    return [...prefix, "listen", ...args];
  }

  return [...prefix, ...args];
}
