export const languages = ["en", "ru", "de", "fr", "es", "it"];
export function locale(choice: string, browser: string) {
  const code = choice === "auto" ? browser.toLowerCase().split(/[-_]/)[0] : choice;
  return languages.includes(code) ? code : "en";
}

export const dictionaryDefaults = "en,ru,de,fr,es,it";
export function dictionaries(value: unknown) {
  if (typeof value !== "string" || !value ||
      languages.filter(code => value.split(",").includes(code)).join(",") !== value)
    throw Error("Invalid dictionaries");
  return value.split(",");
}
