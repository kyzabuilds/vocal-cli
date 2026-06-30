import {
  parseGatewayOptions,
  printJson,
  withClient,
  type GatewayOptions,
  type ModelInfo,
  type ModelsResult,
} from "./gateway.js";

export interface ModelsOptions extends GatewayOptions {
  json?: boolean;
}

export async function modelsCommand(options: ModelsOptions): Promise<void> {
  const gateway = parseGatewayOptions(options);
  await withClient(gateway, async (client) => {
    const result = await client.models();
    if (options.json) {
      printJson(result);
      return;
    }

    renderModels(result);
  });
}

function renderModels(result: ModelsResult): void {
  if (result.modelsDir) {
    console.log("Local models directory:");
    console.log(`  ${result.modelsDir}`);
    console.log("");
  }

  console.log("Local models:");
  if (result.local.length === 0) {
    const extensions = result.supportedExtensions?.join(", ") ?? ".bin or .gguf";
    console.log(`  No ${extensions} model files found.`);
  } else {
    for (const model of result.local) {
      console.log(`  ${formatModel(model)}`);
    }
  }

  console.log("");
  console.log("Recommended starter models:");
  for (const model of result.recommended) {
    const label = [
      model.name?.padEnd(10),
      model.size?.padEnd(6),
      model.language?.padEnd(12),
      model.fileNames?.join(" or "),
    ].filter(Boolean).join(" ");
    console.log(`  ${label || formatModel(model)}`);
    if (model.notes) {
      console.log(`    ${model.notes}`);
    }
  }
}

function formatModel(model: ModelInfo): string {
  return model.path ?? model.name ?? model.fileNames?.join(" or ") ?? JSON.stringify(model);
}
