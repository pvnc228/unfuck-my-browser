import "./models.js";
import "./diagnostic.js";
import "./spelling.js";
import { start } from "./tabs.js";
import { canDiscard } from "./vault.js";
import { startSessions } from "./sessions.js";

startSessions();
start(canDiscard);
