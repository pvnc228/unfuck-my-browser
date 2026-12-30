const locales = ["en", "de", "fr", "es", "it"] as const;
type Locale = typeof locales[number];

const translations: Record<string, readonly [string, string, string, string, string]> = {
  "Помощь": ["Help", "Hilfe", "Aide", "Ayuda", "Aiuto"],
  "Частые вопросы": ["FAQ", "Häufige Fragen", "Questions fréquentes", "Preguntas frecuentes", "Domande frequenti"],
  "Как принять подсказку?": ["How do I accept a suggestion?", "Wie übernehme ich einen Vorschlag?", "Comment accepter une suggestion ?", "¿Cómo acepto una sugerencia?", "Come accetto un suggerimento?"],
  "После пробела выберите вариант стрелками и нажмите Tab. Esc скроет подсказку, Ctrl+Z отменит замену.": ["After a space, use the arrow keys to choose a suggestion and press Tab. Esc dismisses it. Ctrl+Z undoes a replacement.", "Nach einem Leerzeichen mit den Pfeiltasten auswählen und mit Tab übernehmen. Esc blendet den Vorschlag aus. Strg+Z macht die Änderung rückgängig.", "Après une espace, choisissez avec les flèches et appuyez sur Tab. Échap masque la suggestion. Ctrl+Z annule le remplacement.", "Tras un espacio, elige con las flechas y pulsa Tab. Esc oculta la sugerencia. Ctrl+Z deshace el cambio.", "Dopo uno spazio scegli con le frecce e premi Tab. Esc nasconde il suggerimento. Ctrl+Z annulla la sostituzione."],
  "Нужна ли модель для проверки орфографии?": ["Do I need a model for spelling?", "Brauche ich ein Modell für die Rechtschreibung?", "Faut-il un modèle pour corriger l’orthographe ?", "¿Necesito un modelo para la ortografía?", "Serve un modello per l’ortografia?"],
  "Нет. Словари и исправление раскладки работают без сети. Отправка текста модели по умолчанию выключена.": ["No. Dictionaries and keyboard layout correction work offline. Sending text to a model is off by default.", "Nein. Wörterbücher und Layoutkorrektur funktionieren offline. Text wird standardmäßig an kein Modell gesendet.", "Non. Les dictionnaires et la correction de disposition du clavier fonctionnent hors ligne. L’envoi à un modèle est désactivé par défaut.", "No. Los diccionarios y la corrección del teclado funcionan sin conexión. El envío a un modelo está desactivado por defecto.", "No. I dizionari e la correzione del layout funzionano offline. L’invio a un modello è disattivato per impostazione predefinita."],
  "Как сохранить данные при обновлении?": ["How do I keep my data when updating?", "Wie behalte ich meine Daten beim Update?", "Comment conserver mes données lors d’une mise à jour ?", "¿Cómo conservo mis datos al actualizar?", "Come conservo i dati durante un aggiornamento?"],
  "Сделайте зашифрованную копию сессий и словаря. Сохраните ключ восстановления отдельно. Замените файлы в той же папке и перезагрузите расширение.": ["Export an encrypted backup of sessions and dictionary. Keep the recovery key separately. Replace the files in the same folder and reload the extension.", "Sitzungen und Wörterbuch verschlüsselt sichern. Den Wiederherstellungsschlüssel getrennt aufbewahren. Dateien im selben Ordner ersetzen und die Erweiterung neu laden.", "Exportez une sauvegarde chiffrée des sessions et du dictionnaire. Gardez la clé de récupération à part. Remplacez les fichiers dans le même dossier et rechargez l’extension.", "Exporta una copia cifrada de las sesiones y el diccionario. Guarda la clave de recuperación por separado. Reemplaza los archivos en la misma carpeta y vuelve a cargar la extensión.", "Esporta una copia cifrata delle sessioni e del dizionario. Conserva la chiave di recupero separatamente. Sostituisci i file nella stessa cartella e ricarica l’estensione."],
  "Авторы и лицензии": ["Credits and licences", "Mitwirkende und Lizenzen", "Crédits et licences", "Créditos y licencias", "Crediti e licenze"],
  "Участники Tatoeba предоставили тексты для локальной статистики пар слов. Полный список имён и условия использования доступны ниже.": ["Tatoeba contributors provided the sentences used to count word pairs locally. See the contributor list and terms below.", "Die Sätze für die lokale Wortpaarstatistik stammen von Tatoeba-Mitwirkenden. Namen und Bedingungen stehen unten.", "Les phrases des contributeurs de Tatoeba ont servi à compter les paires de mots. Consultez les crédits et les conditions ci-dessous.", "Las frases de los colaboradores de Tatoeba se usaron para contar pares de palabras. Consulta los créditos y las condiciones a continuación.", "Le frasi dei collaboratori di Tatoeba sono state usate per contare le coppie di parole. Nomi e condizioni sono disponibili qui sotto."],
  "Документ": ["Document", "Dokument", "Document", "Documento", "Documento"],
  "Уведомления и источники": ["Notices and sources", "Hinweise und Quellen", "Mentions et sources", "Avisos y fuentes", "Avvisi e fonti"],
  "Участники Tatoeba": ["Tatoeba contributors", "Tatoeba-Mitwirkende", "Contributeurs Tatoeba", "Colaboradores de Tatoeba", "Collaboratori di Tatoeba"],
  "Не удалось открыть документ. Выберите его ещё раз.": ["Could not open this document. Select it again.", "Dokument konnte nicht geöffnet werden. Bitte erneut auswählen.", "Impossible d’ouvrir ce document. Sélectionnez-le à nouveau.", "No se pudo abrir el documento. Vuelve a seleccionarlo.", "Impossibile aprire il documento. Selezionalo di nuovo."],
  "Сообщить об ошибке": ["Report a bug", "Fehler melden", "Signaler un bug", "Informar de un error", "Segnala un errore"],
  "Отчёт на GitHub будет публичным. Укажите версию и шаги для повтора. Не прикладывайте ключи, переписку и личные ссылки.": ["GitHub issues are public. Include the version and steps to reproduce. Leave out keys, messages and private links.", "GitHub-Issues sind öffentlich. Version und Schritte zum Nachstellen angeben. Keine Schlüssel, Nachrichten oder privaten Links teilen.", "Les signalements GitHub sont publics. Indiquez la version et les étapes à reproduire. Ne joignez ni clés, ni messages, ni liens privés.", "Los informes en GitHub son públicos. Indica la versión y los pasos para reproducir el error. Omite claves, mensajes y enlaces privados.", "Le segnalazioni su GitHub sono pubbliche. Indica la versione e i passaggi per riprodurre il problema. Ometti chiavi, messaggi e link privati."],
  "Настройки · Unfuck My Browser": ["Settings · Unfuck My Browser", "Einstellungen · Unfuck My Browser", "Paramètres · Unfuck My Browser", "Configuración · Unfuck My Browser", "Impostazioni · Unfuck My Browser"],
  "Unfuck My Browser · Настройки": ["Unfuck My Browser · Settings", "Unfuck My Browser · Einstellungen", "Unfuck My Browser · Paramètres", "Unfuck My Browser · Configuración", "Unfuck My Browser · Impostazioni"],
  "Доступ сайта": ["Site access", "Websitezugriff", "Accès du site", "Acceso del sitio", "Accesso al sito"],
  "Настройки": ["Settings", "Einstellungen", "Paramètres", "Configuración", "Impostazioni"],
  "Вкладки": ["Tabs", "Tabs", "Onglets", "Pestañas", "Schede"],
  "Предупреждать о дублях": ["Warn about duplicates", "Vor Duplikaten warnen", "Signaler les doublons", "Avisar de duplicados", "Avvisa dei duplicati"],
  "Выгружать после простоя": ["Discard after idle", "Bei Inaktivität verwerfen", "Décharger après une période d'inactivité", "Descartar tras un período de inactividad", "Sospendi dopo un periodo di inattività"],
  "Минимальное время без активности": ["Minimum idle time", "Mindestdauer ohne Aktivität", "Durée minimale d'inactivité", "Tiempo mínimo de inactividad", "Tempo minimo di inattività"],
  "мин": ["min", "Min.", "min", "min", "min"],
  "сек": ["sec", "Sek.", "s", "s", "s"],
  "Сохранить": ["Save", "Speichern", "Enregistrer", "Guardar", "Salva"],
  "Chrome может задержать проверку. При возврате страница загрузится заново. Вкладки с вводом, формами, медиаплеерами или неизвестным состоянием пропускаются.": [
    "Chrome may delay the check. When you return, the page will reload. Tabs with input, forms, media players, or an unknown state are skipped.",
    "Chrome kann die Prüfung verzögern. Bei Ihrer Rückkehr wird die Seite neu geladen. Tabs mit Eingaben, Formularen, Medienplayern oder unbekanntem Zustand werden übersprungen.",
    "Chrome peut retarder la vérification. À votre retour, la page sera rechargée. Les onglets avec du texte saisi, des formulaires, des lecteurs multimédias ou un état inconnu sont ignorés.",
    "Chrome puede retrasar la comprobación. Al volver, la página se cargará de nuevo. Se omiten las pestañas con texto introducido, formularios, reproductores multimedia o un estado desconocido.",
    "Chrome potrebbe ritardare il controllo. Al tuo ritorno, la pagina verrà ricaricata. Le schede con testo inserito, moduli, lettori multimediali o stato sconosciuto vengono ignorate."
  ],
  "Исключения": ["Exceptions", "Ausnahmen", "Exceptions", "Excepciones", "Eccezioni"],
  "Добавляйте вкладки и сайты через значок расширения. Список очистится при перезапуске браузера или перезагрузке расширения.": [
    "Add tabs and sites using the extension icon. The list is cleared when the browser restarts or the extension reloads.",
    "Fügen Sie Tabs und Websites über das Erweiterungssymbol hinzu. Die Liste wird beim Neustart des Browsers oder Neuladen der Erweiterung geleert.",
    "Ajoutez des onglets et des sites via l'icône de l'extension. La liste sera effacée au redémarrage du navigateur ou au rechargement de l'extension.",
    "Añade pestañas y sitios mediante el icono de la extensión. La lista se borrará al reiniciar el navegador o recargar la extensión.",
    "Aggiungi schede e siti tramite l'icona dell'estensione. L'elenco verrà cancellato al riavvio del browser o al ricaricamento dell'estensione."
  ],
  "Исправление ввода": ["Input correction", "Eingabekorrektur", "Correction de saisie", "Corrección de escritura", "Correzione del testo"],
  "После пробела": ["After a space", "Nach einem Leerzeichen", "Après une espace", "Después de un espacio", "Dopo uno spazio"],
  "Предложить замену по Tab": ["Suggest replacement with Tab", "Ersatz mit Tab vorschlagen", "Proposer un remplacement avec Tab", "Sugerir reemplazo con Tab", "Suggerisci la sostituzione con Tab"],
  "Исправлять автоматически": ["Correct automatically", "Automatisch korrigieren", "Corriger automatiquement", "Corregir automáticamente", "Correggi automaticamente"],
  "Не исправлять": ["Do not correct", "Nicht korrigieren", "Ne pas corriger", "No corregir", "Non correggere"],
  "Предлагать варианты замены": ["Offer replacement options", "Ersatzvarianten anbieten", "Proposer des variantes de remplacement", "Ofrecer variantes de sustitución", "Offri varianti di sostituzione"],
  "По умолчанию выключено. До пяти ручных вариантов: стрелки выбирают, Tab вставляет, Esc скрывает, Ctrl+Z отменяет.": [
    "Off by default. Up to five manual candidates: arrows choose, Tab inserts, Escape hides, Ctrl+Z undoes.",
    "Standardmäßig aus. Bis zu fünf manuelle Kandidaten: Pfeiltasten wählen, Tab fügt ein, Esc blendet aus, Strg+Z macht rückgängig.",
    "Désactivé par défaut. Jusqu’à cinq candidats manuels : les flèches choisissent, Tab insère, Échap masque, Ctrl+Z annule.",
    "Desactivado de forma predeterminada. Hasta cinco candidatos manuales: las flechas eligen, Tab inserta, Esc oculta, Ctrl+Z deshace.",
    "Disattivato per impostazione predefinita. Fino a cinque candidati manuali: le frecce scelgono, Tab inserisce, Esc nasconde, Ctrl+Z annulla."
  ],
  "Проверка работает без сети. Раскладка EN ↔ RU. После пробела нажмите Ctrl+Shift+. для варианта с диакритикой (schon → schön).": [
    "Works offline. EN ↔ RU keyboard layout. After a space, press Ctrl+Shift+. for an accented spelling (schon → schön).",
    "Funktioniert offline. Tastaturlayout EN ↔ RU. Nach einem Leerzeichen mit Strg+Umschalt+. eine Schreibweise mit Akzent oder Umlaut anfordern (schon → schön).",
    "Fonctionne hors ligne. Clavier EN ↔ RU. Après une espace, appuyez sur Ctrl+Maj+. pour une variante avec signe diacritique (schon → schön).",
    "Funciona sin conexión. Teclado EN ↔ RU. Después de un espacio, pulsa Ctrl+Mayús+. para ver una variante con diacríticos (schon → schön).",
    "Funziona offline. Tastiera EN ↔ RU. Dopo uno spazio, premi Ctrl+Maiusc+. per una variante con segni diacritici (schon → schön)."
  ],
  "Локальная таблица выбора подсказок использует данные Tatoeba (снимок 26 декабря 2026): CC BY 2.0 FR и CC0. Исходные предложения не хранятся и не отправляются; сведения об авторах — в ATTRIBUTION.md и rerank.NOTICE.txt.": [
    "The local suggestion-ranking table uses Tatoeba data (snapshot 26 December 2026): CC BY 2.0 FR and CC0. Source sentences are not stored or sent; contributor details are in ATTRIBUTION.md and rerank.NOTICE.txt.",
    "Die lokale Tabelle zur Rangfolge der Vorschläge verwendet Tatoeba-Daten (Stand 26. Dezember 2026): CC BY 2.0 FR und CC0. Quellsätze werden weder gespeichert noch gesendet; Angaben zu den Mitwirkenden stehen in ATTRIBUTION.md und rerank.NOTICE.txt.",
    "La table locale de classement des suggestions utilise des données Tatoeba (instantané du 26 décembre 2026) : CC BY 2.0 FR et CC0. Les phrases sources ne sont ni conservées ni envoyées ; les informations sur les contributeurs figurent dans ATTRIBUTION.md et rerank.NOTICE.txt.",
    "La tabla local de clasificación de sugerencias usa datos de Tatoeba (instantánea del 26 de diciembre de 2026): CC BY 2.0 FR y CC0. Las frases originales no se guardan ni se envían; los datos de los colaboradores están en ATTRIBUTION.md y rerank.NOTICE.txt.",
    "La tabella locale per l'ordine dei suggerimenti usa dati Tatoeba (istantanea del 26 dicembre 2026): CC BY 2.0 FR e CC0. Le frasi originali non vengono memorizzate né inviate; i dettagli sui contributori sono in ATTRIBUTION.md e rerank.NOTICE.txt."
  ],
  "Проверка ядра": ["Core check", "Kernprüfung", "Vérification du noyau", "Comprobación del núcleo", "Verifica del nucleo"],
  "Локально посчитаем символы в строке": ["Count the characters in the string locally", "Zeichen in der Zeichenfolge lokal zählen", "Compter localement les caractères de la chaîne", "Contar localmente los caracteres de la cadena", "Conta localmente i caratteri della stringa"],
  "Проверка ещё не запускалась.": ["The check has not been run yet.", "Die Prüfung wurde noch nicht gestartet.", "La vérification n'a pas encore été lancée.", "La comprobación aún no se ha iniciado.", "Il controllo non è ancora stato avviato."],
  "Проверить": ["Check", "Prüfen", "Vérifier", "Comprobar", "Verifica"],
  "Единица времени": ["Time unit", "Zeiteinheit", "Unité de temps", "Unidad de tiempo", "Unità di tempo"],
  "Модель": ["Model", "Modell", "Modèle", "Modelo", "Modello"],
  "Настройки модели, правила и ключ не входят в резервную копию.": ["Model settings, rules and keys are excluded from backups.", "Sicherungen enthalten keine Modelleinstellungen, Regeln oder Schlüssel.", "La sauvegarde exclut les paramètres du modèle, les règles et la clé.", "La copia excluye los ajustes del modelo, reglas y clave.", "Il backup esclude impostazioni del modello, regole e chiave."],
  "Доступ": ["Access", "Zugriff", "Accès", "Acceso", "Accesso"],
  "Без модели": ["Without a model", "Ohne Modell", "Sans modèle", "Sin modelo", "Senza modello"],
  "Только сайты из списка": ["Only listed sites", "Nur Websites in der Liste", "Sites de la liste uniquement", "Solo los sitios de la lista", "Solo i siti nell'elenco"],
  "Все сайты, кроме списка": ["All sites except those listed", "Alle Websites außer den Websites in der Liste", "Tous les sites sauf ceux de la liste", "Todos los sitios excepto los de la lista", "Tutti i siti tranne quelli nell'elenco"],
  "Общий список · точные имена сайтов без портов, через пробел": [
    "Shared list · exact site names without ports, separated by spaces",
    "Gemeinsame Liste · genaue Websitenamen ohne Ports, durch Leerzeichen getrennt",
    "Liste commune · noms de sites exacts sans ports, séparés par des espaces",
    "Lista compartida · nombres exactos de sitios sin puertos, separados por espacios",
    "Elenco condiviso · nomi esatti dei siti senza porte, separati da spazi"
  ],
  "Провайдер": ["Provider", "Anbieter", "Fournisseur", "Proveedor", "Provider"],
  "OpenAI / совместимый API": ["OpenAI / compatible API", "OpenAI / kompatible API", "OpenAI / API compatible", "OpenAI / API compatible", "OpenAI / API compatibile"],
  "Chrome · встроенная модель": ["Chrome · built-in model", "Chrome · integriertes Modell", "Chrome · modèle intégré", "Chrome · modelo integrado", "Chrome · modello integrato"],
  "Базовый адрес API": ["Base API address", "API-Basisadresse", "Adresse de base de l'API", "Dirección base de la API", "Indirizzo API di base"],
  "Модель · для Chrome укажите код языка": ["Model · enter a language code for Chrome", "Modell · für Chrome einen Sprachcode angeben", "Modèle · indiquez un code de langue pour Chrome", "Modelo · indica un código de idioma para Chrome", "Modello · inserisci un codice lingua per Chrome"],
  "Ключ API": ["API key", "API-Schlüssel", "Clé API", "Clave de API", "Chiave API"],
  "Удалить сохранённый ключ": ["Delete saved key", "Gespeicherten Schlüssel löschen", "Supprimer la clé enregistrée", "Eliminar la clave guardada", "Elimina la chiave salvata"],
  "Доверяйте только проверенным адресам. Сервер получит текст и ключ. Даже локальный сервер может передавать данные дальше.": [
    "Trust only verified addresses. The server will receive the text and key. Even a local server can forward data.",
    "Vertrauen Sie nur geprüften Adressen. Der Server erhält den Text und den Schlüssel. Auch ein lokaler Server kann Daten weiterleiten.",
    "Ne faites confiance qu'aux adresses vérifiées. Le serveur recevra le texte et la clé. Même un serveur local peut transférer les données.",
    "Confía solo en direcciones verificadas. El servidor recibirá el texto y la clave. Incluso un servidor local puede reenviar datos.",
    "Fidati solo degli indirizzi verificati. Il server riceverà il testo e la chiave. Anche un server locale può inoltrare i dati."
  ],
  "Агент отправляет введённый запрос действия в выбранную модель только после предпросмотра и явной отправки. Текст страницы, выделение, список вкладок, адреса, заголовки, история и правила сайтов не отправляются. Действуют те же правила доступа, блокировки хранилища и бюджета. Запросы и планы не сохраняются.": [
    "The agent sends your typed action request to the selected model only after preview and explicit Send. Page text, selection, tab lists, addresses, titles, history and site rules are not sent. The same access, vault lock and budget rules apply. Requests and plans are not saved.",
    "Der Agent sendet Ihre eingegebene Aktionsanfrage erst nach Vorschau und ausdrücklichem Senden an das ausgewählte Modell. Seitentext, Auswahl, Tab-Listen, Adressen, Titel, Verlauf und Websiteregeln werden nicht gesendet. Es gelten dieselben Zugriffs-, Tresor- und Budgetregeln. Anfragen und Pläne werden nicht gespeichert.",
    "L’agent n’envoie votre demande d’action saisie au modèle choisi qu’après un aperçu et un envoi explicite. Le texte de la page, la sélection, la liste des onglets, les adresses, les titres, l’historique et les règles par site ne sont pas envoyés. Les mêmes règles d’accès, de verrouillage du coffre et de budget s’appliquent. Les demandes et les plans ne sont pas enregistrés.",
    "El agente envía la solicitud de acción que escribes al modelo seleccionado solo tras la vista previa y un envío explícito. No se envían el texto de la página, la selección, la lista de pestañas, las direcciones, los títulos, el historial ni las reglas del sitio. Se aplican las mismas reglas de acceso, bloqueo de la bóveda y presupuesto. Las solicitudes y los planes no se guardan.",
    "L’agente invia la richiesta di azione digitata al modello selezionato solo dopo l’anteprima e un invio esplicito. Testo della pagina, selezione, elenco delle schede, indirizzi, titoli, cronologia e regole del sito non vengono inviati. Valgono le stesse regole di accesso, blocco dell’archivio e budget. Richieste e piani non vengono salvati."
  ],
  "Дополнение текста": ["Text completion", "Textergänzung", "Complétion de texte", "Completar texto", "Completamento del testo"],
  "Вручную": ["Manual", "Manuell", "Manuel", "Manual", "Manuale"],
  "Через 800 мс": ["After 800 ms", "Nach 800 ms", "Après 800 ms", "Tras 800 ms", "Dopo 800 ms"],
  "По скорости набора": ["Adaptive", "Adaptiv", "Adaptatif", "Adaptativo", "Adattivo"],
  "API — Ctrl+Shift+Space для просмотра, ещё раз для отправки. Esc отменяет. Для остановки выберите ручной режим и сохраните. Встроенная модель работает после паузы без подтверждения.": ["API · Ctrl+Shift+Space previews, repeat to send. Esc cancels. Save Manual to stop. The built-in model runs after a pause without confirmation.", "API · Ctrl+Shift+Space für Vorschau, erneut zum Senden. Esc bricht ab. Zum Stoppen Manuell speichern. Das integrierte Modell läuft nach einer Pause ohne Bestätigung.", "API · Ctrl+Shift+Space pour afficher, puis envoyer. Esc annule. Enregistrez Manuel pour arrêter. Le modèle intégré démarre après une pause sans confirmation.", "API · Ctrl+Shift+Space para revisar, repite para enviar. Esc cancela. Guarda Manual para detener. El modelo integrado funciona tras una pausa sin confirmar.", "API · Ctrl+Shift+Space per anteprima, ripeti per inviare. Esc annulla. Salva Manuale per fermare. Il modello integrato parte dopo una pausa senza conferma."],
  "После паузы отправлять текст, контекст и правила без подтверждения только для сайтов из списка. Возможны расходы. Маскированный текст требует подтверждения.": ["After a pause, send drafts, context and rules without confirmation only for listed sites. Charges may apply. Masked text requires confirmation.", "Nach einer Pause Text, Kontext und Regeln nur für gelistete Websites ohne Bestätigung senden. Kosten möglich. Maskierter Text erfordert Bestätigung.", "Après une pause, envoyer texte, contexte et règles sans confirmation pour les sites listés uniquement. Frais possibles. Confirmez le texte masqué.", "Tras una pausa, enviar texto, contexto y reglas sin confirmar solo para sitios de la lista. Puede haber cargos. Confirma el texto oculto.", "Dopo una pausa invia testo, contesto e regole senza conferma solo per i siti elencati. Possibili costi. Conferma il testo mascherato."],
  "Контекст сайта · видео и канал, ответ или тема обсуждения": ["Site context · video and channel, reply or thread title", "Website-Kontext · Video und Kanal, Antwort oder Thema", "Contexte du site · vidéo et chaîne, réponse ou sujet", "Contexto del sitio · vídeo y canal, respuesta o tema", "Contesto del sito · video e canale, risposta o argomento"],
  "Подсказки для сайтов": ["Site presets", "Website-Vorgaben", "Préréglages par site", "Ajustes por sitio", "Preimpostazioni per sito"],
  "Отключить подсказки для сайтов": ["Disable site presets", "Website-Vorgaben deaktivieren", "Désactiver les préréglages", "Desactivar ajustes por sitio", "Disattiva preimpostazioni"],
  "Правила сайта ниже имеют приоритет": ["Site rules below take priority", "Die folgenden Website-Regeln haben Vorrang", "Les règles ci-dessous sont prioritaires", "Las reglas siguientes tienen prioridad", "Le regole sotto hanno la priorità"],
  "Восстановить подсказки": ["Reset presets", "Vorgaben zurücksetzen", "Réinitialiser", "Restablecer ajustes", "Ripristina preimpostazioni"],
  "Контекст дополнения": ["Completion context", "Kontext für Textergänzung", "Contexte de complétion", "Contexto de la generación", "Contesto del completamento"],
  "Только текст поля": ["Field text only", "Nur Feldtext", "Texte du champ uniquement", "Solo el texto del campo", "Solo il testo del campo"],
  "Также до трёх последних сообщений": ["Also include up to three recent messages", "Auch die letzten drei Nachrichten", "Inclure également jusqu'à trois messages récents", "Incluir también hasta tres mensajes recientes", "Includi anche fino a tre messaggi recenti"],
  "Также сообщения и заголовок раздела": ["Also include messages and the section heading", "Auch Nachrichten und Abschnittstitel", "Inclure également les messages et le titre de la section", "Incluir también los mensajes y el título de la sección", "Includi anche messaggi e titolo della sezione"],
  "Общие правила": ["General rules", "Allgemeine Regeln", "Règles générales", "Reglas generales", "Regole generali"],
  "Правила сайтов · по одной строке на точный адрес без пути": [
    "Site rules · one exact address per line, without a path",
    "Website-Regeln · eine genaue Adresse pro Zeile, ohne Pfad",
    "Règles par site · une adresse exacte par ligne, sans chemin",
    "Reglas por sitio · una dirección exacta por línea, sin ruta",
    "Regole per sito · un indirizzo esatto per riga, senza percorso"
  ],
  "example.org Используй деловой стиль": [
    "example.org Use a professional tone",
    "example.org Verwende einen sachlichen Stil",
    "example.org Utilisez un ton professionnel",
    "example.org Usa un tono profesional",
    "example.org Usa un tono professionale"
  ],
  "Набор правил сайтов · JSON-файл": [
    "Site rule pack · JSON file",
    "Website-Regelpaket · JSON-Datei",
    "Paquet de règles de site · fichier JSON",
    "Paquete de reglas de sitio · archivo JSON",
    "Pacchetto di regole per sito · file JSON"
  ],
  "Скачать правила сайтов": [
    "Download site rules",
    "Website-Regeln herunterladen",
    "Télécharger les règles de site",
    "Descargar reglas de sitio",
    "Scarica regole per sito"
  ],
  "Проверка набора правил": [
    "Pack preview",
    "Paketvorschau",
    "Aperçu du paquet",
    "Vista previa del paquete",
    "Anteprima del pacchetto"
  ],
  "Итоговые правила сайтов": [
    "Resulting site rules",
    "Resultierende Website-Regeln",
    "Règles de site résultantes",
    "Reglas de sitio resultantes",
    "Regole per sito risultanti"
  ],
  "Применить к правилам сайтов": [
    "Apply to site rules",
    "Auf Website-Regeln anwenden",
    "Appliquer aux règles de site",
    "Aplicar a las reglas de sitio",
    "Applica alle regole per sito"
  ],
  "Запросы и расходы · UTC": ["Requests and costs · UTC", "Anfragen und Kosten · UTC", "Requêtes et coûts · UTC", "Solicitudes y costes · UTC", "Richieste e costi · UTC"],
  "Считаются попытки отправки во все модели. Неделя с понедельника. Пустое поле отключает лимит.": [
    "Attempts to send to all models are counted. The week starts on Monday. Leave the field empty to disable the limit.",
    "Sendversuche für alle Modelle werden gezählt. Die Woche beginnt am Montag. Ein leeres Feld deaktiviert das Limit.",
    "Les tentatives d'envoi à tous les modèles sont comptabilisées. La semaine commence le lundi. Laissez le champ vide pour désactiver la limite.",
    "Se cuentan los intentos de envío a todos los modelos. La semana empieza el lunes. Deja el campo vacío para desactivar el límite.",
    "Vengono conteggiati i tentativi di invio a tutti i modelli. La settimana inizia di lunedì. Lascia il campo vuoto per disattivare il limite."
  ],
  "За последние 60 секунд": ["In the last 60 seconds", "In den letzten 60 Sekunden", "Au cours des 60 dernières secondes", "En los últimos 60 segundos", "Negli ultimi 60 secondi"],
  "За день": ["Per day", "Pro Tag", "Par jour", "Al día", "Al giorno"],
  "Бюджет облачных запросов за месяц, USD": ["Monthly cloud request budget, USD", "Monatliches Budget für Cloud-Anfragen, USD", "Budget mensuel des requêtes cloud, USD", "Presupuesto mensual para solicitudes en la nube, USD", "Budget mensile per le richieste cloud, USD"],
  "Ввод, USD за миллион токенов": ["Input, USD per million tokens", "Eingabe, USD pro Million Tokens", "Entrée, USD par million de jetons", "Entrada, USD por millón de tokens", "Input, USD per milione di token"],
  "Чтение из кэша, USD за миллион токенов": ["Cache read, USD per million tokens", "Cache-Lesezugriffe, USD pro Million Tokens", "Lecture du cache, USD par million de jetons", "Lectura de caché, USD por millón de tokens", "Lettura dalla cache, USD per milione di token"],
  "По цене ввода": ["At the input price", "Zum Eingabepreis", "Au prix d'entrée", "Al precio de entrada", "Al prezzo di input"],
  "Вывод, USD за миллион токенов": ["Output, USD per million tokens", "Ausgabe, USD pro Million Tokens", "Sortie, USD par million de jetons", "Salida, USD por millón de tokens", "Output, USD per milione di token"],
  "Максимум входных токенов модели (полное окно контекста)": [
    "Model input token maximum (full context window)",
    "Maximale Eingabe-Tokenzahl des Modells (vollständiges Kontextfenster)",
    "Nombre maximal de jetons d'entrée du modèle (fenêtre de contexte complète)",
    "Máximo de tokens de entrada del modelo (ventana de contexto completa)",
    "Numero massimo di token in input del modello (finestra di contesto completa)"
  ],
  "Заполнить пустые поля из API OpenRouter": ["Fill empty fields from the OpenRouter API", "Leere Felder mit Daten aus der OpenRouter-API ausfüllen", "Remplir les champs vides à partir de l'API OpenRouter", "Rellenar los campos vacíos desde la API de OpenRouter", "Compila i campi vuoti dall'API di OpenRouter"],
  "Проверьте тариф перед сохранением. Оценка не учитывает доплаты провайдера. При бюджете нужны цены ввода и вывода и размер окна. Резервируем полное окно и 1024 токена ответа. Без отчёта резерв остаётся до конца месяца. Неизвестные расходы блокируют новые облачные запросы при включённом бюджете.": [
    "Check the rate before saving. The estimate does not include provider surcharges. A budget requires input and output prices and the context window size. The full window and 1,024 response tokens are reserved. Without a report, the reservation remains until the end of the month. Unknown costs block new cloud requests when a budget is enabled.",
    "Prüfen Sie den Tarif vor dem Speichern. Die Schätzung berücksichtigt keine Zuschläge des Anbieters. Für ein Budget sind Eingabe- und Ausgabepreise sowie die Größe des Kontextfensters erforderlich. Das gesamte Fenster und 1024 Antwort-Tokens werden reserviert. Ohne Bericht bleibt die Reservierung bis zum Monatsende bestehen. Unbekannte Kosten blockieren bei aktiviertem Budget neue Cloud-Anfragen.",
    "Vérifiez le tarif avant l'enregistrement. L'estimation ne tient pas compte des suppléments du fournisseur. Un budget nécessite les prix d'entrée et de sortie ainsi que la taille de la fenêtre de contexte. La fenêtre complète et 1 024 jetons de réponse sont réservés. Sans rapport, la réservation reste jusqu'à la fin du mois. Les coûts inconnus bloquent les nouvelles requêtes cloud lorsque le budget est activé.",
    "Comprueba la tarifa antes de guardar. La estimación no incluye recargos del proveedor. Un presupuesto requiere los precios de entrada y salida y el tamaño de la ventana de contexto. Se reservan la ventana completa y 1024 tokens de respuesta. Sin un informe, la reserva se mantiene hasta fin de mes. Los costes desconocidos bloquean nuevas solicitudes en la nube cuando hay un presupuesto activado.",
    "Controlla la tariffa prima di salvare. La stima non include i sovrapprezzi del provider. Per un budget servono i prezzi di input e output e la dimensione della finestra di contesto. Vengono riservati l'intero contesto e 1024 token di risposta. Senza un report, la prenotazione rimane fino alla fine del mese. I costi sconosciuti bloccano le nuove richieste cloud quando è attivo un budget."
  ],
  "Сохранить модель": ["Save model", "Modell speichern", "Enregistrer le modèle", "Guardar modelo", "Salva modello"],
  "Не выгружать до перезапуска": ["Do not discard until restart", "Bis zum Neustart nicht verwerfen", "Ne pas décharger avant le redémarrage", "No descartar hasta reiniciar", "Non sospendere fino al riavvio"],
  "Эту вкладку": ["This tab", "Diesen Tab", "Cet onglet", "Esta pestaña", "Questa scheda"],
  "Спросить модель": ["Ask the model", "Modell fragen", "Demander au modèle", "Preguntar al modelo", "Chiedi al modello"],
  "Дополнить текст · Tab": ["Complete text · Tab", "Text ergänzen · Tab", "Compléter le texte · Tab", "Completar texto · Tab", "Completa il testo · Tab"],
  "Показать текст поля": ["Show field text", "Feldtext anzeigen", "Afficher le texte du champ", "Mostrar el texto del campo", "Mostra il testo del campo"],
  "Отправить как показано": ["Send as shown", "Wie angezeigt senden", "Envoyer tel qu'affiché", "Enviar tal como se muestra", "Invia come mostrato"],
  "Отмена": ["Cancel", "Abbrechen", "Annuler", "Cancelar", "Annulla"]
};

function translateRoot(root: Document | DocumentFragment, language: Locale) {
  const index = locales.indexOf(language);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent || parent.closest("code, pre, textarea, script, style, [contenteditable]:not([contenteditable='false'])")) continue;
    const original = node.nodeValue ?? "";
    const source = original.trim();
    const translated = translations[source]?.[index];
    if (!source || !translated) continue;
    const start = original.indexOf(source);
    node.nodeValue = original.slice(0, start) + translated + original.slice(start + source.length);
  }

  for (const element of root.querySelectorAll<HTMLElement>("[aria-label], [placeholder], [title]")) {
    for (const attribute of ["aria-label", "placeholder", "title"]) {
      const source = element.getAttribute(attribute);
      const translated = source && translations[source]?.[index];
      if (translated) element.setAttribute(attribute, translated);
    }
  }
}

export function translateStatic(lang: string): void {
  const requested = lang.trim().toLowerCase().split(/[-_]/, 1)[0] ?? "";
  const language = requested === "ru" ? "ru" : locales.includes(requested as Locale) ? requested as Locale : "en";
  document.documentElement.lang = language;
  if (language === "ru") return;

  translateRoot(document, language);
  for (const template of document.querySelectorAll<HTMLTemplateElement>("template")) {
    translateRoot(template.content, language);
  }
}
