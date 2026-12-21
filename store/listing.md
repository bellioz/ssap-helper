# Chrome Web Store — поля карточки

## Store listing

**Название:** `SSAP Helper`

**Краткое описание (до 132 символов):**

```
SSAP Helper: группировка partxref по рынкам, копирование кодов опций, поиск опций на dec.vin и чистка блоков на bimmer.work.
```

**Подробное описание:**

```
SSAP Helper — помощник для работы с каталогами BMW на realoem.com, dec.vin и bimmer.work.

Возможности:

• realoem.com — группировка результатов partxref по рынкам (US Models / Other Markets) и фазам LCI / Pre-LCI, наглядная таблица с сортировкой и копированием в TSV для Excel / Google Sheets.
• realoem.com — коды опций без лишних ссылок и подсветка совпадений.
• realoem.com — копирование опций из блока «For vehicles with» с фильтром по Yes и поддержкой логики AND/OR.
• realoem.com — скрытие рекламных блоков и навязчивых элементов интерфейса.
• dec.vin — поиск опций по коду или названию на странице результата, подсветка совпадений, копирование найденных опций. Доступен опциональный режим работы через веб-прокси.
• bimmer.work — поиск опций по коду или названию, компактное отображение списка опций, скрытие баннеров, донатов и рекламных блоков.
• Справочник «Поколения BMW» — 105 поколений и 443 версии для рынка США (1975–2026): двигатели, мощность, крутящий момент, КПП и примечания по годам.

Все настройки хранятся в chrome.storage.sync и синхронизируются между устройствами через ваш аккаунт Chrome. Расширение не собирает и не передаёт личные данные.
```

**Категория:** `Productivity` (или `Tools`, если доступна в вашем аккаунте)

**Язык:** русский

**Иконка:** `chrome-ext/icons/icon-128.png`

**Скриншоты:** `store/screenshots/` (1280×800)

## Privacy practices

**Single purpose:**

```
Enhance BMW parts and options research on realoem.com, dec.vin and bimmer.work with grouped tables, option search and copy tools, ad cleanup, and an offline BMW generations reference.
```

**Data usage:** расширение не собирает и не продаёт пользовательские данные; настройки хранятся локально/в `chrome.storage.sync`; содержимое страниц и буфер обмена обрабатываются локально в браузере.

**Remote code:** No — весь код входит в пакет расширения.

**Обоснования разрешений (для ревьюеров):**

```
storage — Saves user settings and syncs them via chrome.storage.sync. No personal data is collected.
activeTab — Reads the active tab URL/title to open the matching options tab and apply features to the current page.
declarativeNetRequest — Blocks ad and tracker requests initiated by realoem.com using the static rules in rules/ads.json (AdThrive/Raptive, Google Ads, rapt-i-*.net).
clipboardWrite — Copies option codes and tables only when the user clicks copy.
scripting — Registers an optional content script (decvin-proxy) at runtime only after the user grants the optional host permission for the web-proxy feature.
Host permissions (realoem.com, dec.vin, bimmer.work) — Inject the extension UI and features into these three sites.
Optional host permission (*://*/*) — Used only when the user explicitly enables the optional web-proxy feature for dec.vin; the script verifies the page belongs to dec.vin before acting.
```

**Privacy policy URL:** ссылка на опубликованный `store/privacy-policy.html`
(например, GitHub Pages).

**Test instructions / notes for reviewer:**

```
The extension works on realoem.com (showparts/partxref pages), dec.vin result pages and bimmer.work options pages. An optional web-proxy mode for dec.vin asks for an additional host permission only after the user enables it in Options → dec.vin.
```
