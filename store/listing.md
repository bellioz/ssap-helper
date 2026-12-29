# Chrome Web Store — поля карточки

## Store listing

**Название:** `SSAP Helper`

**Краткое описание (до 132 символов):**

```
SSAP Helper: таблицы запчастей BMW на realoem.com, поиск опций на dec.vin и bimmer.work, фото с bid.cars и справочник моделей.
```

**Подробное описание:**

```
SSAP Helper — бесплатное расширение для подбора запчастей и проверки комплектации BMW. Оно делает удобнее realoem.com, dec.vin и bimmer.work, убирает рекламу, сохраняет фото лотов bid.cars по VIN и добавляет офлайн-справочник моделей BMW для рынка США.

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

bid.cars, фото на dec.vin и bimmer.work
• На странице лота bid.cars появляется кнопка «Сохранить фото в SSAP Helper»: она запоминает VIN и ссылки на фотографии лота в локальной базе расширения.
• При декодировании этого VIN на dec.vin сохранённые фото показываются прямо на странице под блоком «Vehicle photos»: клик открывает просмотр с листанием стрелками влево-вправо, миниатюрами и закрытием по Esc; в просмотре подгружаются полноразмерные оригиналы (при выданном разрешении на pluto.bid.car), фото можно приближать и отдалять колесиком мыши и перетаскивать увеличенное изображение; можно перейти на лот или удалить запись.
• На bimmer.work сохранённые фото показываются только на вкладке Vehicle — над таблицей автомобиля, в светлой карточке.
• Рядом с VIN на dec.vin и bimmer.work есть кнопка перехода на лот bid.cars (если он сохранён) или на поиск по архиву bid.cars по этому VIN.
• В блоке Identification на dec.vin после строки VIN показывается строка с последними 7 символами VIN.
• Всё хранится только в вашем браузере, без серверов и аккаунтов. Фото загружаются с сервера bid.cars и требуют интернета.

Справочник «Поколения BMW»
• 105 поколений и 443 версии для рынка США с 1975 по 2026 год: двигатель, мощность, крутящий момент, коробки передач и примечания по годам.
• Пометки Pre-LCI и LCI показывают, выпускалась ли версия до или после обновления модели.
• Поиск по модели, двигателю, шасси и примечаниям, фильтры по году и серии, переключатель метрических и имперских единиц.
• Экспорт в CSV и печать. Справочник работает без интернета.

ПРИВАТНОСТЬ
Расширение не собирает и не передаёт личные данные. Настройки хранятся в вашем аккаунте Chrome и синхронизируются между устройствами. Сохранённые с bid.cars фото (VIN и ссылки) лежат только в локальном хранилище браузера. Реклама блокируется прямо в браузере, без сторонних серверов.
```

**Категория:** `Productivity` (или `Tools`, если доступна в вашем аккаунте)

**Язык:** русский

**Иконка:** `chrome-ext/icons/icon-128.png`

**Скриншоты:** `store/screenshots/` (1280×800)

## Privacy practices

**Single purpose:**

```
Enhance BMW parts and options research on realoem.com, dec.vin and bimmer.work with grouped tables, option search and copy tools, ad cleanup, auction photo saving from bid.cars, and an offline BMW generations reference.
```

**Data usage:** расширение не собирает и не продаёт пользовательские данные; настройки хранятся локально/в `chrome.storage.sync`, сохранённые с bid.cars VIN и ссылки на фото — локально в `chrome.storage.local`; содержимое страниц и буфер обмена обрабатываются локально в браузере.

**Remote code:** No — весь код входит в пакет расширения.

**Обоснования разрешений (для ревьюеров):**

```
storage — Saves user settings and syncs them via chrome.storage.sync. No personal data is collected.
activeTab — Reads the active tab URL/title to open the matching options tab and apply features to the current page.
declarativeNetRequest — Blocks ad and tracker requests initiated by realoem.com using the static rules in rules/ads.json (AdThrive/Raptive, Google Ads, rapt-i-*.net).
clipboardWrite — Copies option codes and tables only when the user clicks copy.
scripting — Registers optional content scripts (decvin-proxy for the web-proxy feature, bidcars for saving auction photos) at runtime only after the user grants the corresponding optional host permission.
Host permissions (realoem.com, dec.vin, bimmer.work) — Inject the extension UI and features into these three sites.
Optional host permission (*://*/*) — Used only when the user explicitly enables the optional web-proxy feature for dec.vin; the script verifies the page belongs to dec.vin before acting.
Optional host permission (*://*.bid.cars/*) — Used only when the user explicitly enables photo saving on bid.cars in Options → bid.cars; injects the "Сохранить фото в SSAP Helper" button on lot pages, stores VIN + photo URLs in chrome.storage.local, and covers the mercury.bid.cars photo CDN used to display saved photos (including direct background fetches when a web-proxy blocks cross-origin images). Nothing is sent to third parties.
```

**Privacy policy URL:** https://bellioz.github.io/ssap-helper/store/privacy-policy.html

**Test instructions / notes for reviewer:**

```
The extension works on realoem.com (showparts/partxref pages), dec.vin result pages and bimmer.work options pages. An optional web-proxy mode for dec.vin asks for an additional host permission only after the user enables it in Options → dec.vin. Photo saving from bid.cars is optional too: after enabling it in Options → bid.cars and granting the bid.cars host permission, a "Сохранить фото в SSAP Helper" button appears on bid.cars lot pages; saved VINs and photo URLs are stored locally and shown in a gallery on dec.vin result pages with the same VIN.
```
