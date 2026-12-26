import "./models.js";
import "./diagnostic.js";
import "./spelling.js";
import { start } from "./tabs.js";
import { canDiscard } from "./vault.js";
import { startSessions } from "./sessions.js";
import { startRecommendations } from "./recommendations.js";

startSessions();
start(canDiscard);
startRecommendations(canDiscard);
