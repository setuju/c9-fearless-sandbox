import { loadDataset } from "./src/data.mjs";
import { createSandboxServer } from "./src/server.mjs";

const fixturePath = new URL("./src/fixture-multi.json", import.meta.url);
const dataset = await loadDataset(fixturePath);
const server = createSandboxServer(dataset);
const port = Number(process.env.PORT ?? 4173);

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`Coach Stress-Test Sandbox sample app: http://127.0.0.1:${port}\n`);
});