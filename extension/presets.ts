const tone = "Match the tone without forced slang. Do not invent opinions or facts.";
export const presets = [
  "www.youtube.com Continue a YouTube comment.",
  "web.telegram.org Continue a brief chat reply.",
  "www.reddit.com Continue a reply in the current Reddit thread.",
  "github.com Continue a GitHub technical discussion.",
  "mail.google.com Continue an email with the draft's level of formality."
].map(line => line + " " + tone).join("\n");

export function siteRules(host: string, domains = "", defaults = presets) {
  const match = (line: string) => line.startsWith(host + " ");
  const custom = domains.split("\n").filter(match);
  return custom.length ? custom.join("\n") : defaults.split("\n").filter(match).join("\n");
}
