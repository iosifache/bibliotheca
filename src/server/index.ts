import { createApplication } from "./app.js";
import { loadConfig } from "./config.js";

import { cli } from "./cli.js";
async function main() {
  const host = await cli(process.argv.slice(2));
  if (!host) return;
  const config = loadConfig();
  const application = await createApplication(config);
  const server = application.app.listen(config.port, host, () => {
    console.log(`Bibliotheca listening at ${config.adminOrigin.origin}`);
  });
  application.setServer(server);

  let stopping = false;
  async function stop(signal: string): Promise<void> {
    if (stopping) return;
    stopping = true;
    console.log(`Received ${signal}; stopping`);
    try {
      await application.close();
      process.exitCode = 0;
    } catch (error) {
      console.error(
        "Shutdown failed",
        error instanceof Error ? error.message : "unknown error",
      );
      process.exitCode = 1;
    }
  }

  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
