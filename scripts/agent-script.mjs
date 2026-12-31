// Puts the program that agents use to send a flight into the built site, as one readable file without dependencies.
import { rolldown } from "rolldown"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), b = await rolldown({ input: path.join(root, "tools/send-flight.ts"), platform: "node" });
await b.write({ file: path.join(root, "dist/time-attack/send-flight.mjs"), format: "esm" }); console.log("send-flight.mjs: built");
