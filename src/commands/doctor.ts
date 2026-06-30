import {
  parseGatewayOptions,
  printJson,
  withClient,
  type DoctorResult,
  type GatewayOptions,
} from "./gateway.js";

export interface DoctorOptions extends GatewayOptions {
  json?: boolean;
}

export async function doctorCommand(options: DoctorOptions): Promise<void> {
  const gateway = parseGatewayOptions(options);
  await withClient(gateway, async (client) => {
    const result = await client.doctor();
    if (options.json) {
      printJson(result);
      return;
    }

    renderDoctor(result);
  });
}

function renderDoctor(result: DoctorResult): void {
  console.log("Vocal doctor");
  console.log("");

  for (const check of result.checks) {
    const mark = check.ok ? "ok" : "missing";
    console.log(`${mark.padEnd(8)} ${check.label}: ${check.detail}`);
    if (!check.ok && check.hint) {
      console.log(`         hint: ${check.hint}`);
    }
  }

  if (result.nextStep) {
    console.log("");
    console.log(`Next step: ${result.nextStep}`);
  }
}
