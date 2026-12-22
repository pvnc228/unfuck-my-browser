// Russian, English, German, French, Spanish, Italian.
const copy = [
  ["Вкладки", "Tabs", "Tabs", "Onglets", "Pestañas", "Schede"],
  ["Предупреждать о дублях", "Warn about duplicates", "Vor Duplikaten warnen", "Signaler les doublons", "Avisar de duplicados", "Avvisa dei duplicati"],
  ["Выгружать после простоя", "Discard after idle", "Bei Inaktivität verwerfen", "Décharger après une période d'inactivité", "Descartar tras un período de inactividad", "Sospendi dopo un periodo di inattività"],
  ["мин", "min", "Min.", "min", "min", "min"],
  ["Не выгружать до перезапуска", "Do not discard until restart", "Bis zum Neustart nicht verwerfen", "Ne pas décharger avant le redémarrage", "No descartar hasta reiniciar", "Non sospendere fino al riavvio"],
  ["Эту вкладку", "This tab", "Diesen Tab", "Cet onglet", "Esta pestaña", "Questa scheda"],
  ["Хранилище закрыто", "Vault locked", "Tresor gesperrt", "Coffre verrouillé", "Bóveda bloqueada", "Cassaforte bloccata"],
  ["Открыть", "Unlock", "Entsperren", "Déverrouiller", "Desbloquear", "Sblocca"],
  ["Подсказки выключены", "Suggestions off", "Vorschläge deaktiviert", "Suggestions désactivées", "Sugerencias desactivadas", "Suggerimenti disattivati"],
  ["Проверяем соединение…", "Checking connection…", "Verbindung wird geprüft…", "Vérification de la connexion…", "Comprobando la conexión…", "Verifica della connessione…"],
  ["Нет связи. Проверьте адрес модели.", "Connection failed. Check the model URL.", "Keine Verbindung. Modelladresse prüfen.", "Échec de connexion. Vérifiez l’adresse du modèle.", "Error de conexión. Revisa la URL del modelo.", "Connessione non riuscita. Controlla l’URL del modello."],
  ["Настройки", "Settings", "Einstellungen", "Paramètres", "Configuración", "Impostazioni"],
  ["Ввод текста", "Typing", "Texteingabe", "Saisie", "Escritura", "Digitazione"],
  ["Хранилище", "Vault", "Tresor", "Coffre", "Bóveda", "Cassaforte"],
  ["Минимальное время без активности", "Minimum idle time", "Mindestdauer ohne Aktivität", "Durée minimale d'inactivité", "Tiempo mínimo de inactividad", "Tempo minimo di inattività"],
  ["Chrome может задержать проверку. При возврате страница загрузится заново. Вкладки с вводом, формами, медиаплеерами или неизвестным состоянием пропускаются.", "Chrome may delay the check. When you return, the page will reload. Tabs with input, forms, media players, or an unknown state are skipped.", "Chrome kann die Prüfung verzögern. Bei Ihrer Rückkehr wird die Seite neu geladen. Tabs mit Eingaben, Formularen, Medienplayern oder unbekanntem Zustand werden übersprungen.", "Chrome peut retarder la vérification. À votre retour, la page sera rechargée. Les onglets avec du texte saisi, des formulaires, des lecteurs multimédias ou un état inconnu sont ignorés.", "Chrome puede retrasar la comprobación. Al volver, la página se cargará de nuevo. Se omiten las pestañas con texto introducido, formularios, reproductores multimedia o un estado desconocido.", "Chrome potrebbe ritardare il controllo. Al tuo ritorno, la pagina verrà ricaricata. Le schede con testo inserito, moduli, lettori multimediali o stato sconosciuto vengono ignorate."],
  ["Принять", "Accept", "Annehmen", "Accepter", "Aceptar", "Accetta"],
  ["Отклонить", "Dismiss", "Verwerfen", "Ignorer", "Descartar", "Ignora"],
  ["Это макет. Пароль не нужен.", "Preview only. No password needed.", "Vorschau. Kein Passwort erforderlich.", "Aperçu sans mot de passe.", "Vista previa sin contraseña.", "Anteprima senza password."],
  ["Макет · Вымышленные данные", "Control samples · Fictional data", "Entwurf · Beispieldaten", "Maquette · Données fictives", "Maqueta · Datos ficticios", "Prototipo · Dati fittizi"],
  ["Отправлю черновик", "I’ll send the draft", "Ich schicke den Entwurf", "J’enverrai le brouillon", "Enviaré el borrador", "Invierò la bozza"],
  ["после обеда.", "after lunch.", "nach dem Mittagessen.", "après le déjeuner.", "después de comer.", "dopo pranzo."],
];
const lang = document.querySelector("#lang");
const theme = document.querySelector("#theme");
function render() {
  document.documentElement.className = theme.value;
  document.documentElement.lang = document.querySelector("#sample").lang = lang.value;
  for (const item of document.querySelectorAll("[data-i]")) {
    item.textContent = copy[item.dataset.i][lang.selectedIndex];
  }
}
theme.onchange = lang.onchange = render;
render();
document.querySelector("#unlock").onclick = () => document.querySelector("dialog").showModal();
for (const toggle of document.querySelectorAll("[data-pair]")) {
  toggle.onchange = () => {
    for (const other of document.querySelectorAll("[data-pair]")) {
      if (other.dataset.pair === toggle.dataset.pair) other.checked = toggle.checked;
    }
  };
}
const minutes = document.querySelector("input[type=number]");
minutes.oninput = () => {
  if (minutes.validity.valid) document.querySelector("output").value = minutes.value;
};
