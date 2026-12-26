import { languages, locale } from "./languages.js";
import { translateStatic } from "./static.js";
import { setLanguage } from "./messages.js";
import { apply, savePreferences, decode, encode, fields, local, maxBytes, synced, type Field, type Preferences } from "./portability.js";

const names = ["English", "Русский", "Deutsch", "Français", "Español", "Italiano"];
const labels = {
  yes: "Yes|Да|Ja|Oui|Sí|Sì",
  no: "No|Нет|Nein|Non|No|No",
  language: "Interface language|Язык интерфейса|Anzeigesprache|Langue de l’interface|Idioma de la interfaz|Lingua dell’interfaccia",
  dictionaries: "Spelling dictionaries|Словари проверки|Wörterbücher|Dictionnaires|Diccionarios|Dizionari",
  automatic: "Discard idle tabs|Выгрузка вкладок|Tabs entladen|Décharger les onglets|Descartar pestañas|Sospendi schede",
  warnings: "Duplicate warnings|Предупреждения о дублях|Duplikatwarnungen|Alertes de doublons|Avisos de duplicados|Avvisi di duplicati",
  seconds: "Idle seconds|Секунды простоя|Sekunden inaktiv|Secondes d’inactivité|Segundos de inactividad|Secondi di inattività",
  mode: "Typing mode|Режим ввода|Eingabemodus|Mode de saisie|Modo de escritura|Modalità di digitazione",
  candidates: "Suggestion options|Варианты замены|Ersatzvarianten|Variantes de remplacement|Variantes de sustitución|Varianti di sostituzione",
  guide: "Quick start|Быстрый старт|Schnellstart|Prise en main|Inicio rápido|Guida rapida",
  skip: "Dismiss guide|Скрыть подсказки|Anleitung schließen|Fermer le guide|Cerrar guía|Chiudi guida",
  try: "Offline demo · type Hello for a sample completion, ghbdtn or првиет for Russian. Press Tab to accept.|Демо без сети · введите Hello для примера дополнения, ghbdtn или првиет для исправления на русском. Принять по Tab.|Offline-Demo · Hello für eine Beispielergänzung, ghbdtn oder првиет für Russisch. Mit Tab übernehmen.|Démo hors ligne · tapez Hello pour une suggestion, ghbdtn ou првиет pour le russe. Acceptez avec Tab.|Demo sin conexión · escribe Hello para completar, ghbdtn o првиет para ruso. Acepta con Tab.|Demo offline · digita Hello per un completamento, ghbdtn o првиет per il russo. Accetta con Tab.",
  protect: "Set up protection for personal words and sessions. Choose a provider after unlocking. AI is off by default.|Настройте защиту для личных слов и сессий. После разблокировки можно выбрать провайдера. ИИ по умолчанию выключен.|Schutz für eigene Wörter und Sitzungen einrichten. Nach dem Entsperren Anbieter wählen. KI ist zunächst aus.|Activez la protection des mots personnels et des sessions. Choisissez un fournisseur après déverrouillage. IA désactivée par défaut.|Protege tus palabras y sesiones. Elige un proveedor tras desbloquear. IA desactivada de forma predeterminada.|Proteggi parole e sessioni. Scegli un fornitore dopo lo sblocco. IA disattivata per impostazione predefinita.",
  vault: "Protection and models|Защита и модели|Schutz und Modelle|Protection et modèles|Protección y modelos|Protezione e modelli",
  transfer: "Transfer settings|Перенос настроек|Einstellungen übertragen|Transférer les réglages|Transferir ajustes|Trasferisci impostazioni",
  detail: "Only the six preferences below. Chrome may keep sync data on this device only.|Только шесть параметров ниже. Chrome может сохранить данные синхронизации только на этом устройстве.|Nur die sechs Einstellungen unten. Chrome speichert Sync-Daten eventuell nur lokal.|Uniquement les six réglages ci-dessous. Chrome peut conserver les données de synchronisation en local.|Solo los seis ajustes siguientes. Chrome puede guardar los datos sincronizados solo en este dispositivo.|Solo le sei impostazioni sotto. Chrome potrebbe conservare i dati sincronizzati solo su questo dispositivo.",
  save: "Export JSON|Экспорт JSON|JSON exportieren|Exporter JSON|Exportar JSON|Esporta JSON",
  file: "Import JSON|Импорт JSON|JSON importieren|Importer JSON|Importar JSON|Importa JSON",
  push: "Send to Chrome Sync|В Chrome Sync|An Chrome Sync senden|Envoyer à Chrome Sync|Enviar a Chrome Sync|Invia a Chrome Sync",
  pull: "Read Chrome Sync|Из Chrome Sync|Chrome Sync lesen|Lire Chrome Sync|Leer Chrome Sync|Leggi Chrome Sync",
  confirm: "Apply selected changes|Применить выбранное|Auswahl anwenden|Appliquer la sélection|Aplicar selección|Applica selezione",
  none: "No changes|Нет изменений|Keine Änderungen|Aucune modification|Sin cambios|Nessuna modifica",
  done: "Saved in Chrome|Сохранено в Chrome|In Chrome gespeichert|Enregistré dans Chrome|Guardado en Chrome|Salvato in Chrome",
  failed: "Check the file or settings and retry. Chrome Sync may be full or unavailable.|Проверьте файл или настройки и повторите. В Chrome Sync может не быть места или доступа.|Datei und Einstellungen prüfen und erneut versuchen. Chrome Sync ist eventuell voll oder nicht verfügbar.|Vérifiez le fichier ou les réglages et réessayez. Chrome Sync peut être plein ou indisponible.|Revisa el archivo o los ajustes y vuelve a intentarlo. Chrome Sync puede estar lleno o no disponible.|Controlla il file o le impostazioni e riprova. Chrome Sync potrebbe essere pieno o non disponibile.",
  reload: "Changing language or importing reloads this page. Save edits first.|Смена языка и импорт перезагрузят страницу. Сначала сохраните изменения.|Sprachwechsel und Import laden die Seite neu. Änderungen zuerst speichern.|Changer de langue ou importer recharge la page. Enregistrez d’abord vos modifications.|Cambiar de idioma o importar recarga la página. Guarda antes los cambios.|La modifica della lingua e l’importazione ricaricano la pagina. Salva prima le modifiche.",
};
function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export async function boot() {
  const state = await chrome.storage.local.get({ language: "auto", dismissed: false });
  const choice = typeof state.language === "string" ? state.language : "auto";
  const lang = locale(choice, chrome.i18n.getUILanguage());
  const t = (id: keyof typeof labels) => labels[id].split("|")[languages.indexOf(lang)];
  document.documentElement.lang = lang;
  setLanguage(lang);
  translateStatic(lang);
  if (document.body.classList.contains("popup")) {
    if (!state.dismissed) {
      const open = element("button", t("guide"));
      open.onclick = () => chrome.runtime.openOptionsPage();
      document.querySelector("footer")!.append(open);
    }
    return;
  }
  const section = element("section");
  section.id = "preferences";
  document.querySelector("article")!.prepend(section);
  const language = element("select");
  language.id = "language";
  language.add(new Option("Auto", "auto"));
  languages.forEach((code, i) => language.add(new Option(names[i], code)));
  language.value = choice;
  const title = element("label", t("language") + " ");
  title.append(language);
  const notice = element("p");
  notice.role = "status";
  const failed = () => { notice.textContent = t("failed"); };
  language.onchange = () => savePreferences({ language: language.value })
    .then(() => location.reload()).catch(failed);
  const group = element("fieldset");
  group.append(element("legend", t("dictionaries")));
  const guide = element("details");
  guide.open = !state.dismissed;
  guide.append(element("summary", t("guide")));
  const skip = element("button", t("skip"));
  skip.id = "dismiss";
  skip.onclick = () => {
    guide.open = false;
    guide.querySelector("summary")!.focus();
    chrome.storage.local.set({ dismissed: true }).catch(failed);
  };
  const demo = element("input");
  demo.id = "demo";
  demo.autocomplete = "off";
  demo.spellcheck = false;
  demo.maxLength = 32;
  const prompt = element("label", t("try"));
  prompt.append(demo);
  const hint = element("p");
  hint.role = "status";
  hint.id = "demo-tip";
  let revision = 0;
  demo.oninput = async () => {
    const id = ++revision;
    hint.textContent = "";
    const word = demo.value;
    if (!/^\p{L}{4,32}$/u.test(word)) return;
    const result = await chrome.runtime.sendMessage({ type: "correct", word }).catch(() => null);
    if (revision === id && typeof result === "string") hint.textContent = result;
  };
  demo.onblur = () => { revision++; hint.textContent = ""; };
  demo.onkeydown = event => {
    if (event.key === "Escape") { revision++; hint.textContent = ""; }
    if (event.key !== "Tab" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || !hint.textContent) return;
    event.preventDefault();
    demo.value = hint.textContent;
    hint.textContent = "";
  };
  for (const [key, selector] of [["mode", "#typing"], ["vault", "#vault"]] as const) {
    const button = element("button", t(key));
    button.onclick = () => {
      const target = document.querySelector<HTMLElement>(selector);
      if (!target) return;
      if (key === "vault") target.tabIndex = -1;
      target.focus();
      target.scrollIntoView({ block: "start" });
    };
    guide.append(button);
  }
  guide.append(skip, element("p", t("protect")), prompt, hint);
  section.append(title, element("p", t("reload")), guide, group, notice);
  const transfer = element("details");
  transfer.id = "transfer";
  transfer.append(element("summary", t("transfer")), element("p", t("detail")),
    element("p", fields.map(k => t(k)).join(" · ")));
  section.append(transfer);
  try {
    const prefs = await local();
    const boxes = languages.map((code, i) => {
      const label = element("label");
      const box = element("input");
      box.type = "checkbox";
      box.value = code;
      box.checked = prefs.dictionaries.split(",").includes(code);
      label.append(box, " " + names[i]);
      group.append(label);
      return box;
    });
    group.onchange = async event => {
      const changed = event.target as HTMLInputElement;
      const selected = boxes.filter(box => box.checked);
      if (!selected.length) { changed.checked = true; return; }
      group.disabled = true;
      revision++;
      hint.textContent = "";
      try { await savePreferences({ dictionaries: selected.map(b => b.value).join(",") }); }
      catch { changed.checked = !changed.checked; failed(); }
      finally { group.disabled = false; }
    };
  } catch { failed(); }
  const display = (key: Field, value: Preferences[Field] | undefined) => {
    if (value === undefined) return "—";
    if (key === "mode") return document.querySelector<HTMLOptionElement>(`#typing option[value="${value}"]`)!.text;
    if (key === "language") return language.querySelector<HTMLOptionElement>(`option[value="${value}"]`)!.text;
    if (typeof value === "boolean") return value ? t("yes") : t("no");
    return String(value);
  };
  const preview = element("div");
  preview.role = "status";
  const file = element("input");
  file.type = "file";
  file.accept = ".json";
  const upload = element("label", t("file"));
  upload.append(file);
  const save = element("button", t("save"));
  save.id = "export";
  save.onclick = async () => {
    try {
      const link = element("a");
      link.href = URL.createObjectURL(new Blob([encode(await local())], { type: "application/json" }));
      link.download = "umb-settings.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch { failed(); }
  };
  let generation = 0;
  async function show(direction: "file" | "push" | "pull", source?: File) {
    const id = ++generation;
    preview.replaceChildren();
    try {
      if (source && source.size > maxBytes) throw Error();
      const there: Partial<Preferences> = source ? decode(await source.text()) : await synced();
      const here = await local();
      if (generation !== id) return;
      const selected = new Set<Field>();
      const confirm = element("button", t("confirm"));
      confirm.disabled = true;
      const [from, to] = direction === "push" ? [there, here] : [here, there];
      for (const key of fields) {
        if (to[key] === undefined || from[key] === to[key]) continue;
        const row = element("label");
        const check = element("input");
        check.type = "checkbox";
        check.value = key;
        check.onchange = () => {
          if (check.checked) selected.add(key);
          else selected.delete(key);
          confirm.disabled = !selected.size;
        };
        row.append(check, " " + t(key) + " · " + display(key, from[key]) + " → " + display(key, to[key]));
        preview.append(row);
      }
      if (!preview.childElementCount) { preview.textContent = t("none"); return; }
      preview.prepend(element("strong", t(direction)));
      confirm.onclick = async () => {
        preview.replaceChildren();
        try {
          await apply(direction, [...selected], here, there);
          if (direction !== "push") location.reload();
          else preview.textContent = t("done");
        } catch { preview.textContent = t("failed"); }
      };
      preview.append(confirm);
    } catch { if (id === generation) preview.textContent = t("failed"); }
  }
  file.onchange = () => {
    const source = file.files?.[0];
    file.value = "";
    if (source) void show("file", source);
  };
  transfer.append(save, upload);
  for (const direction of ["push", "pull"] as const) {
    const button = element("button", t(direction));
    button.id = direction;
    button.onclick = () => show(direction);
    transfer.append(button);
  }
  transfer.append(preview);
}
