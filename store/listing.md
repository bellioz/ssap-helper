# Chrome Web Store — поля карточки

## Store listing

**Название:** `SSAP Helper`

**Краткое описание (до 132 символов):**

```
SSAP Helper: понятные таблицы запчастей BMW на realoem.com, поиск опций на dec.vin и bimmer.work, без рекламы и справочник моделей.
```

**Подробное описание:**

```
SSAP Helper — бесплатное расширение для подбора запчастей и проверки комплектации BMW. Оно делает удобнее три сайта — realoem.com, dec.vin и bimmer.work — убирает рекламу и добавляет офлайн-справочник моделей BMW для рынка США.

ЧТО УМЕЕТ

realoem.com
• Список совместимых версий детали показывается двумя понятными таблицами: для рынка США и для остальных стран. Строки можно сортировать, а таблицу — скопировать одной кнопкой и вставить в Excel или Google Таблицы.
• Таблица для остальных стран по умолчанию свёрнута, чтобы не мешать, а кнопка «show original» возвращает исходный вид страницы.
• Коды опций показываются обычным текстом, без лишних ссылок — их удобно выделять и копировать.
• В блоке «For vehicles with» есть кнопка копирования: она берёт только подходящие опции (со значением Yes) и собирает их в готовую фразу.
• Значения Yes и No подсвечиваются, рекламные баннеры и навязчивые элементы страницы скрываются.

dec.vin
• Поиск по опциям прямо на странице результата: по коду или названию, с подсветкой совпадений. Лишние строки скрываются.
• Поиск запускается клавишами / или Ctrl+K, очищается по Esc.
• Рекламные промо-блоки скрываются. Если сайт открыт через веб-прокси, расширение можно переключить в отдельный режим для работы через него.

bimmer.work
• Такой же поиск по опциям — по коду, английскому или немецкому названию.
• Компактный вид списка: без картинок, код и название в одной строке.
• Скрываются баннеры, донаты и рекламные блоки.

Справочник «Поколения BMW»
• 105 поколений и 443 версии для рынка США с 1975 по 2026 год: двигатель, мощность, крутящий момент, коробки передач и примечания по годам.
• Пометки Pre-LCI и LCI показывают, выпускалась ли версия до или после обновления модели.
• Поиск по модели, двигателю, шасси и примечаниям, фильтры по году и серии, переключатель метрических и имперских единиц.
• Экспорт в CSV и печать. Справочник работает без интернета.

ПРИВАТНОСТЬ
Расширение не собирает и не передаёт личные данные. Настройки хранятся в вашем аккаунте Chrome и синхронизируются между устройствами. Реклама блокируется прямо в браузере, без сторонних серверов.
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
