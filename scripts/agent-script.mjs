// Puts the programs that agents use into the built site, each as one readable file without dependencies.
import { rolldown } from "rolldown"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const n of ["send-flight", "measure-flight"]) {
  const b = await rolldown({ input: path.join(root, `tools/${n}.ts`), platform: "node" });
  await b.write({ file: path.join(root, `dist/time-attack/${n}.mjs`), format: "esm" }); console.log(`${n}.mjs: built`);
}
