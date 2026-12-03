// Optional standalone Worker ESM bundle. Wrangler can also deploy worker.mjs directly.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.dirname(fileURLToPath(import.meta.url)),
  out = path.join(root, "dist/server");
fs.mkdirSync(out, { recursive: true });
const calendar = fs.readFileSync(path.join(root, "calendar.mjs"), "utf8").replaceAll("export function", "function");
const organizer = fs.readFileSync(path.join(root, "organizer.mjs"), "utf8").replaceAll("export function", "function");
const proposals =
  "const ProposalLimits=(()=>{\n" +
  fs
    .readFileSync(path.join(root, "proposals.mjs"), "utf8")
    .replace("import {romeParts,romeStart} from './calendar.mjs';", "")
    .replace("export default {", "return {") +
  "\n})();";
const telegram =
  "const Telegram=(()=>{\n" +
  fs
    .readFileSync(path.join(root, "telegram.mjs"), "utf8")
    .replace("import {departureExpiry} from './calendar.mjs';", "")
    .replace("export default {", "return {") +
  "\n})();";
const account =
  "const Accounts=(()=>{\n" +
  fs
    .readFileSync(path.join(root, "account.mjs"), "utf8")
    .replace("import ProposalLimits from './proposals.mjs';", "")
    .replace("export default {", "return {") +
  "\n})();";
const market = fs.readFileSync(path.join(root, "auction-config.mjs"), "utf8").replace("export const", "const");
const auction =
  "const Auction=(()=>{\n" +
  fs
    .readFileSync(path.join(root, "auction.mjs"), "utf8")
    .replace("import Accounts from './account.mjs';", "")
    .replace("import {MARKET} from './auction-config.mjs';", "")
    .replace("export default {", "return {") +
  "\n})();";
const worker = fs
  .readFileSync(path.join(root, "worker.mjs"), "utf8")
  .replace("import {agendaSlots,bookingCutoff} from './calendar.mjs';", "")
  .replace("import {organizerPage} from './organizer.mjs';", "")
  .replace("import Accounts from './account.mjs';", "")
  .replace("import ProposalLimits from './proposals.mjs';", "")
  .replace("import Auction from './auction.mjs';", "");
const source =
  market +
  "\n" +
  auction +
  "\n" +
  calendar +
  "\n" +
  organizer +
  "\n" +
  proposals +
  "\n" +
  account +
  "\n" +
  telegram +
  "\n" +
  worker.replace("import Telegram from './telegram.mjs';", "");
const module = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
if (typeof module.default?.fetch !== "function") throw Error("Worker export missing");
fs.writeFileSync(path.join(out, "index.js"), source);
console.log("Shared Worker ESM bundle valid");
