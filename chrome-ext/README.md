# SSAP Helper — расширение для Chrome

Расширение Manifest V3 для realoem.com, dec.vin и bimmer.work: улучшения
каталога, блокировка рекламы, минималистичный режим, поиск по опциям на dec.vin
(в том числе на dec.vin, открытом через web-proxy: croxy.org, CroxyProxy,
Reflect4-хосты, ProxFree и другие) и bimmer.work, скрытие блока дополнительных
отчётов на bimmer.work, автономный справочник поколений BMW, а также
сохранение фото лотов bid.cars по VIN и их показ на странице декодера dec.vin.

```
chrome-ext/
  manifest.json          манифест MV3
  src/common.js          общие хелперы и VERSION (без гейта)
  src/market.js          partxref: группировка по рынкам
  src/showparts.js       showparts: опции, коды, копирование; точка входа
  content.js             сгенерирован из модулей src/*.js + гейт
  ads.js                 реклама: слоты, плейсхолдеры, поздние вставки
  content-style.js       общий хелпер idempotent <style> (ensure/remove/toggle)
  gate.js                настройки -> CSS + атрибуты data-roe-*
  src/ad-sizes.js        исходник списка рекламных размеров
  ad-sizes.js            копия для gate.js (изолированный мир)
  ad-sizes-main.js       копия для ads.js (MAIN; отдельное имя из-за дедупликации Chromium между мирами)
  decvin.js              dec.vin: поиск по опциям, промо, web-proxy, галерея фото (изолированный мир)
  option-search.js       общая логика поиска по опциям и панель для dec.vin и bimmer.work
  auction.js             bid.cars: разбор VIN/фото, chrome.storage.local, галерея для dec.vin и bimmer.work
  bidcars.js             bid.cars: кнопка «Сохранить фото в SSAP Helper» (динамический скрипт)
  bimmerwork.js          поиск опций, компактный вид, чистка промо и фото с аукциона на bimmer.work
  generations.html/.css/.js  страница справочника поколений BMW
  generations-data.js    сгенерированные данные из tools/bmw_generations
  tools/bmw_generations/ исходные данные справочника поколений BMW
  tools/generate_generations.py  генератор generations-data.js
  tools/runtime-files.ps1        общий сборщик runtime-файлов для pack.ps1 и тестов
  background.js          service worker: регистрация скриптов web-proxy и bid.cars
  settings.json          схема настроек и список функций каталога (источник)
  settings.js            сгенерированная копия для gate.js, popup.js и options.js
  styles.js              текст CSS для gate.js (генерируется)
  theme.js               светлая/тёмная тема: localStorage + chrome.storage.sync
  popup.html/.css/.js    меню по клику: мастер-переключатель, «Поколения BMW», «Настройки»
  options.html/.css/.js  страница настроек: вкладки по сайтам, переключатели
  options-actions.js     действия настроек: отчёт о рекламе, web-proxy, bid.cars (Chrome API)
  icons/                 иконка 16/32/48/128 + исходный SVG
  filters/realoem.txt    экспорт косметических правил uBlock (источник)
  filters/extra.txt      ручные правила: слоты AdThrive, рейлы .gad-*
  filters.css            сгенерированный CSS только для рекламы
  site.css               минималистичный режим: промо, пустая колонка, ширина
  rules/ads.json         статический ruleset declarativeNetRequest
  build.ps1              пересобрать content.js, settings.js, CSS и версию
  pack.ps1               собрать один файл: ../dist/*.zip, (с -Crx) *.crx, (с -Store) *-store.zip
  tests/run.ps1          регрессионные тесты расширения
```

Иконка — `icons/icon.svg` (исходник; PNG 16/32/48/128 лежат рядом в `icons/`).

## Сборка

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

Скрипт собирает `content.js` из модулей `src/common.js`, `src/market.js`,
`src/showparts.js` (UTF-8 без BOM): склеивает их в один IIFE и оборачивает
проверкой `data-roe-catalog`, копирует `src/ad-sizes.js` в `ad-sizes.js` и
`ad-sizes-main.js` (разные имена нужны из-за дедупликации Chromium между
изолированным и MAIN-мирами), собирает `settings.js` из `settings.json`,
`filters.css` (только рекламные правила) и `styles.js` с текстом `filters.css`
+ `site.css` для `gate.js`. Править `content.js`, `settings.js`, `filters.css`
и `styles.js` руками не нужно — они перезаписываются. Версия расширения
задаётся в `manifest.json` и сборкой не меняется; `build.ps1` проверяет, что
`VERSION` в `src/common.js` и `decvin.js` совпадает с манифестом.

## Тесты

```powershell
powershell -ExecutionPolicy Bypass -File tests\run.ps1
```

Проверяется: тестовая страница контент-скрипта, сценарий showparts с блоками
только `=No` (нет кнопок и нет предупреждений), юнит-тесты чистых функций
поиска опций (`tests/option-search.test.html`), справочник поколений BMW
(`tests/generations.test.html`: 105 поколений / 443 версии, поиск, год, серии,
единицы, CSV), переключатели (CSS и `ads.js`,
восстановление скрытого, в том числе с отключённым `requestAnimationFrame`:
sweep использует запасной `setTimeout`), флаги каталога на `showparts`/`partxref`, поиск
опций на dec.vin и галерея фото с аукциона (`tests/decvin.test.html`: фильтр,
счётчик, очистка, перерисовка списка, скрытие промо-блоков и его независимое
выключение, выключение мастер-переключателем, вставка/удаление/возврат
галереи), `auction.js` (`tests/auction.test.html`: VIN, фото bid.cars,
`chrome.storage.local`, разметка галереи, общий контроллер галереи), кнопка bid.cars
(`tests/bidcars.test.html`: сохранение по клику, состояния, перерисовка,
мастер-переключатели), страница настроек с
вкладками по сайтам (`tests/options.test.html`: вкладки `realoem.com` /
`dec.vin` / `bimmer.work` / `bid.cars`, переключение кликом и стрелками, все
переключатели, подсказки, блокировка при мастере off, отчёт в своей вкладке,
переключение и синхронизация тёмной темы, кнопки web-proxy и bid.cars:
запрос/отзыв разрешения, отказ, внешнее изменение, спойлер со ссылками на
прокси, сброс настроек с подтверждением и истечением его таймера),
согласованность `settings.json` ↔ `manifest.json` ↔ `popup.html` ↔
`options.html` ↔ `content.js`, наличие `background.js`, правила регистрации
`decvin-proxy` и `bidcars` (`tests/background.test.html` проверяет замену
устаревшей регистрации, отдельные разрешения и снятие/регистрацию) и проверки
`pageSupported()` в `decvin.js`, а также состав ZIP. Независимые
DOM-фикстуры и catalog-кейсы запускаются в отдельных профилях Chrome
(одновременно не более 6). В начале запускается `tests/build-errors.ps1`: на временных копиях
минимального дерева проверяется, что `build.ps1` отклоняет битые
`manifest.json`/`settings.json` и несовпадающие `VERSION` с ожидаемыми
ошибками. Также вызывается `python tools/generate_generations.py --check`, чтобы
`generations-data.js` совпадал со встроенным набором `tools/bmw_generations/`.
В конце запускается `tests/extension-smoke.ps1` — smoke-тест реального
unpacked-расширения в Edge/Chromium (локальный сервер и подмена хостов через
`--host-resolver-rules`): проверяются инъекция content-скриптов в обоих мирах,
`gate`/`ads`/`content`, dec.vin, bimmer.work и отсутствие ошибок в консоли.
Через CDP (`tests/extension-pages-smoke.py`) там же проверяются реальные
`options.html`, `popup.html` и `generations.html`: вкладки, переключатели,
сохранение в `chrome.storage` после перезагрузки, кнопка сброса с
подтверждением и истечением его 3-секундного таймаута, выключенный мастер на
странице `showparts` и его включение из popup, быстрые переключатели сайтов
в popup (блокировка общим мастером, запись в storage и синхронизация с
настройками), `Esc` в popup и открытие `generations.html` кнопкой popup в
новой вкладке; на странице поколений —
загрузка 105 поколений / 443 версии, горячая клавиша `/` для фокуса поиска,
поиск и пустое состояние, подсветка только видимых совпадений и её снятие при
очистке, сброс фильтров, фильтр по году и серии `X`,
метрические/имперские единицы и переключение темы.
Браузер можно переопределить переменной `SSAP_SMOKE_BROWSER`.
При ошибке скрипт возвращает ненулевой код.
Отдельно `tests/storage-delay-decvin.test.html` и
`tests/storage-delay-bimmerwork.test.html` проверяют поздний ответ
`chrome.storage` (включённые и выключенные настройки), в том числе порядок
`onReady()` → `applySettings()` в `bimmerwork.js`.
Те же тесты запускает GitHub Actions (`.github/workflows/tests.yml`) на
`windows-latest`.

## Установка

1. Открыть `chrome://extensions/`.
2. Включить **Режим разработчика**.
3. **Загрузить распакованное расширение** → выбрать папку `chrome-ext`.
4. Открыть любую страницу `realoem.com/bmw/...` (`showparts` или `partxref`).

После пересборки нажать ⟳ на карточке расширения. Настройки открываются в
`chrome://extensions/` → SSAP Helper → **Параметры расширения** (или ПКМ по
иконке → **Параметры**).

## Один файл (дистрибутив)

```powershell
powershell -ExecutionPolicy Bypass -File pack.ps1         # только zip
powershell -ExecutionPolicy Bypass -File pack.ps1 -Crx    # zip + crx
powershell -ExecutionPolicy Bypass -File pack.ps1 -Store  # zip для Chrome Web Store
```

Результат — в `../dist/`:

| Файл | Как использовать |
| --- | --- |
| `SSAP-Helper-<версия>.zip` | распаковать и «Загрузить распакованное расширение» — надёжный путь; внутри только runtime-файлы, без исходников и скриптов сборки |
| `SSAP-Helper-<версия>.crx` | один файл-установщик; Chrome может отказать в установке не из Web Store (`CRX_REQUIRED_PROOF_MISSING`), в Chromium/Edge обычно ставится |
| `SSAP-Helper-<версия>-store.zip` | загрузить в Chrome Web Store Developer Dashboard (`-Store`): `update_url` удалён, описание проверено на лимит 132 символа; с `-Crx` не сочетается |

`pack.ps1` сначала запускает `build.ps1`, затем берёт список runtime-файлов
прямо из `manifest.json` (content scripts, popup, options, иконки и ссылки
из HTML-страниц) и упаковывает их.
В режиме `-Store` из `manifest.json` в архиве удаляется `update_url`:
обновлениями опубликованного расширения управляет Chrome Web Store. Материалы
для карточки Store и политика конфиденциальности лежат в `../store/`.
Ключ подписи CRX хранится в `%LOCALAPPDATA%\SSAPHelper\pack-key.pem`,
поэтому ID расширения не меняется между сборками — не удаляйте его, если
будете обновлять CRX.

Расширение Manifest V3 нельзя свести к одному JS-файлу: Chrome всегда грузит
папку с `manifest.json`, поэтому «один файл» — это ZIP или CRX.

## Меню и настройки

Клик по иконке открывает `popup.html` — там общий мастер-переключатель
«Включено» (все функции расширения), четыре компактных мастер-переключателя
сайтов (realoem.com / dec.vin / bimmer.work), кнопка «Поколения BMW»
(открывает `generations.html`) и кнопка «Настройки»; `Esc` закрывает popup.
Переключатели сайтов берутся из `settings.tabs` (`masterKey`), пишут
`realoem_master` / `decvin_master` / `bimmerwork_master` в
`chrome.storage.sync`, синхронизируются с `options.html` и блокируются при
выключенном общем мастере. Кнопка «Настройки» смотрит активную вкладку через
`chrome.tabs.query` (разрешение `activeTab`) и открывает
`options.html?tab=realoem`, `?tab=decvin` или `?tab=bimmerwork`; на остальных
страницах — `options.html` через `chrome.runtime.openOptionsPage()`. Остальные настройки
вынесены на отдельную страницу `options.html` (она же доступна как
«Параметры расширения» в `chrome://extensions/` или ПКМ по иконке →
«Параметры») и сгруппированы по вкладкам площадок:

- **realoem.com** — «Блокировка рекламы», «Улучшения каталога»
  (группировка по рынку, коды опций без ссылок, копирование
  «For vehicles with», подсветка Yes / No) и кнопка «Скопировать отчёт о
  рекламе»;
- **dec.vin** — «Поиск по опциям», «Блокировка рекламы» (BMW / MINI
  service history и EpicVIN), кнопка «Включить работу через web-proxy» и спойлер
  «Веб-прокси, с которыми работает расширение» со ссылками;
- **bimmer.work** — «Поиск по опциям» (панель над таблицей опций в светлом
  стиле Bootstrap/bimmer.work: `#f8f9fa`, поле `#fff` с рамкой `#ced4da`,
  фокус `#47ABFF`; общая с dec.vin логика из `option-search.js`,
  переопределение темы в `bimmerwork.js`), «Блокировка рекламы», «Компактное
  отображение опций» и «Фото с аукциона bid.cars» (`bimmerwork_auction`).
  «Блокировка рекламы» убирает
  `#epic_report` и его строку таблицы с «Great news: There may be additional
  records for your vehicle!», строку «Donate to bimmer.work, to keep this
  service online!», строку Mileage «Show mileage of this vehicle» (EpicVIN)
  на странице декодера, а во вкладке Options — баннер OEM NAVIGATIONS и
  ссылку «Get a detailed car report instantly!» (carvertical.deal);
- **bimmer.work — «Компактное отображение опций»** (`bimmerwork_compact`):
  скрывает картинки опций (`/image/options/…`) вместе с их ячейками; немецкую
  строку названия (после второго `<br>`) оборачивает в `span.roe-bw-de` и
  скрывает стилем `roe-bw-english`, оставляя английскую; скрывает первый `<br>`
  (стиль `roe-bw-layout`) и добавляет ячейке класс `roe-bw-option` с отступом
  `0.75em` от кода до названия, чтобы код и название были в одной строке.

Мастер-переключатель «Включено» общий и остаётся над вкладками. В начале
каждой вкладки есть собственный мастер-переключатель **«Включено на <сайт>»**
(`masterKey` вкладки в `settings.json`: `realoem_master` / `decvin_master` /
`bimmerwork_master`):
он выключает все функции площадки, не затрагивая остальные, а при выключении
переключатели функций внутри вкладки блокируются, а блок настроек приглушается. В
шапке рядом с переключателем тёмной темы есть кнопка **«Сбросить настройки»**:
она неактивна при значениях по
умолчанию, первое нажатие включает подтверждение на 3 секунды, второе —
записывает все `defaults` из `settings.js` в `chrome.storage.sync` и
перерисовывает переключатели. Тёмная тема и разрешение web-proxy не сбрасываются. В шапке
страницы настроек есть переключатель **«Тёмная тема»**: тема применяется к
настройкам, popup и справочнику поколений. Выбор хранится в `chrome.storage.sync` (ключ `theme`,
`light` / `dark`) и дублируется в `localStorage` (`ssap_theme`), а `theme.js`
подключается в `<head>` и ставит `data-theme` на `<html>` до первой отрисовки,
чтобы не было вспышки светлой темы. Настройки лежат в `chrome.storage.sync` и
переживают перезапуск браузера; выбранная тема тоже.

Вкладки и строки строятся из `settings.json`: `tabs[]` → `sections[]` →
`rows[]` (`key`, `title`, `hint`), обязательный `masterKey` (ключ
мастер-переключателя площадки), необязательные `masterChangeHint`, `changeHint` и
`actions[]` (например, `report` на вкладке `realoem.com`; у действий могут быть
`label`, `labelOn` и `hint`). Чтобы добавить
новую площадку, достаточно завести её ключи (включая `masterKey`) в `defaults`
и описать вкладку в `tabs` — вёрстка и `options.js` не меняются, а `build.ps1`
проверит, что каждый ключ (кроме `master` и мастер-ключей вкладок) занят ровно
в одной вкладке.

Как это работает:

- `gate.js` (изолированный мир, где доступен `chrome.storage`) сразу ставит
  `data-roe-ready=pending`, затем читает настройки, вставляет/убирает CSS
  (текст лежит в `styles.js`) и публикует итоговое состояние в атрибутах
  `data-roe-css`, `data-roe-catalog`, `data-roe-xref`, `data-roe-delink`,
  `data-roe-copy`, `data-roe-highlight` и `data-roe-ready=on` на `<html>`;
- `ads.js` слушает `data-roe-css` и `data-roe-ready`: пока настройки не готовы,
  не запускается; при выключении снимает inline-стили со всех скрытых
  элементов и останавливает наблюдатель, при включении запускает его заново —
  реклама возвращается без перезагрузки. Sweep планируется через
  `requestAnimationFrame` с запасным `setTimeout(100 мс)`, поэтому плейсхолдеры
  скрываются и при троттлинге кадров (фоновая вкладка/headless);
- `content.js` собирается с обёрткой, которая читает атрибуты в
  `window.__ROE_FEATURES` и пропускает весь скрипт, если каталог выключен.
  Если `gate.js` ещё не применил настройки (`data-roe-ready=pending`), обёртка
  ждёт `data-roe-ready=on` (с запасным таймаутом 3 с), чтобы не работать по
  отсутствующим атрибутам. Дальше `initShowparts()` берёт оттуда флаги
  `delink` / `copy` / `highlight`, а `initMarketGroup()` вызывается только при
  `xref`;
- при смене любой функции каталога `gate.js` перезагружает вкладку: таблицы,
  заменённые ссылки и кнопки аккуратно не откатить.

Мастер-переключатель не стирает значения отдельных функций: при выключении он
гасит их все, при включении возвращает прежний набор.

## Поколения BMW

`generations.html` — автономная страница-справочник: поиск по
модели/двигателю/шасси/примечанию, фильтр по модельному году США, чипы серий,
шкала Pre-LCI / LCI, метрические/имперские единицы момента, экспорт CSV и
печать. Подключён общий `option-search.js`: найденные фрагменты в видимых
строках и заголовках групп оборачиваются в `<mark class="roe-dv-match">`
(`textContent`, безопасно для HTML), снимаются при смене/сбросе запроса и
пересчитываются при переключении единиц. Исходные данные лежат в
`tools/bmw_generations/`, а `tools/generate_generations.py` собирает из них
`generations-data.js` (`python tools/generate_generations.py`, режим `--check`
проверяет актуальность файла). Поле поиска фокусируется клавишами `/` и
`Ctrl+K` (`Cmd+K`); `/` внутри других полей ввода/select не перехватывается.
Страница не делает сетевых запросов; тема берётся из общего `theme.js`.

## Поиск опций на dec.vin

`decvin.js` объявлен в манифесте для `*://*.dec.vin/*` (изолированный мир,
`document_end`) вместе с `settings.js`. Он читает `chrome.storage.sync`
напрямую, поэтому переключатель «Поиск по опциям» применяется на открытой
вкладке сразу, без перезагрузки и без `data-roe-*`-атрибутов.

На странице результата `result.html` dec.vin рисует оборудование после
`fetch('/api/vehicle/<VIN>')`: строки `.eq-row` лежат в `.eq-group` внутри
`.eq-kind` в `#contentBottom`. Скрипт ждёт появления строк через
`MutationObserver`, вставляет над списком панель «Поиск по опциям» и
фильтрует строки по коду и описанию (`S522`, `522`, `S 522`, часть названия).
Панель повторяет оформление dec.vin: блок как `.cat-filter` (фон `--panel`,
рамка `--line`, padding 0.75rem 1rem), моно-подпись в верхнем регистре, поле
как `.pay-input` / `.vin-field input` (фон `--panel-2`, квадратные углы,
моно-шрифт, рамка `--accent` при фокусе). Лучшие совпадения подсвечиваются:
фон `rgba(63,169,245,.14)` и полоса `--accent` слева у строк
`.eq-row.roe-dv-best` (условие `hasConsecutiveMatch` — подстрока кода/названия
или префикс от 2 символов; «S 522» остаётся видимым, но без подсветки
строки). Дополнительно найденный фрагмент кода/названия внутри видимых строк
оборачивается в `<mark class="roe-dv-match">` (общий помощник
`SEARCH.highlight` / `SEARCH.clearHighlights` из `option-search.js`): поиск
без учёта регистра и с нормализацией пробелов/дефисов, несколько вхождений,
подсветка кода/английского/немецкого названия; текст вставляется через
`textContent`, поэтому HTML из опций не исполняется. Метки снимаются при
очистке запроса, отключении поиска и перерисовке; в `decvin.js` их
`MutationObserver` не зацикливается благодаря `takeRecords()`, а в
`bimmerwork.js` `cellNameText` учитывает вложенные `<mark>`. Панель при первом
появлении сама получает фокус (`focusInitial`, с `preventScroll` и только если
на странице не активен другой ввод); клавиши `/` и `Ctrl+K` (`Cmd+K`)
фокусируют поле поиска в любой момент (`aria-keyshortcuts`, `/` в полях ввода
не перехватывается). Пустые группы и
разделы скрываются, счётчик показывает
«Показано: X из Y», кнопка × и `Esc` очищают запрос. При перерисовке
списка (загрузка, переключение сравнения) панель подключается заново и
сохраняет введённый запрос. В режиме сравнения строка заголовка `.eq-head`
не фильтруется. При печати в PDF панель скрыта.

Переключатель «Блокировка рекламы» (`decvin_clean`, включён по умолчанию)
вставляет `<style id="roe-dv-clean">` с правилом
`#mileagePromo,#epicvinPromo{display:none!important;}` — это блоки
«BMW / MINI manufacturer service history» и «EpicVIN VEHICLE HISTORY». Он
работает независимо от поиска: при выключении или мастере off стиль удаляется,
блоки возвращаются (DOM dec.vin не перерисовывается), при включении — снова
скрываются.

Мастер-переключатель гасит обе функции. Выключение «Поиск по опциям» удаляет
панель, скрытые классы `.roe-dv-hidden` и `<style id="roe-dv-style">`;
выключение «Блокировка рекламы» убирает `<style id="roe-dv-clean">`.

### Работа через web-proxy

CroxyProxy открывает dec.vin не под доменом `dec.vin` и не под `croxy.org`, а
с одного из своих IP-адресов: `https://<ip>/result.html?vins=…&__cpo=…`.
Поэтому обычный `matches` для `*.dec.vin` на такой странице не срабатывает.
Чтобы не просить доступ ко всем сайтам при установке, в манифесте разрешение
необязательное: `optional_host_permissions: ["*://*/*"]`, а в `permissions`
добавлен только `scripting`.

- **«Включить работу через web-proxy»** на вкладке dec.vin запрашивает это
  разрешение через `chrome.permissions.request()` (Chrome покажет диалог
  «доступ ко всем сайтам» — это неизбежно, потому что IP-адреса серверов
  Croxy меняются). Повторное нажатие отключает и отзывает разрешение.
  Разрешение действует на все прокси, не только на croxy.org.
- `background.js` (service worker) следит за разрешением (`permissions.onAdded`
  / `onRemoved`, `runtime.onInstalled` / `onStartup`) и регистрирует через
  `chrome.scripting.registerContentScripts()` динамический content script
  `decvin-proxy`: `matches: ["*://*/*"]`, `excludeMatches:
  ["*://*.dec.vin/*"]`, `js: ["settings.js", "content-style.js",
  "option-search.js", "decvin.js"]`, `runAt: "document_end"`. При отзыве
  разрешения скрипт снимается. Динамическая регистрация переживает обновление
  расширения, поэтому service worker сверяет её файлы/метаданные с текущими:
  устаревшую (например старый список `["settings.js", "decvin.js"]`) снимает и
  регистрирует заново. Прямой dec.vin исключён (его закрывает статический
  скрипт из манифеста), а если оба скрипта всё же встретятся на одной странице,
  второй выходит по `window.SSAP_DECVIN`.
- `decvin.js` первым делом (после `window.SSAP_DECVIN`) проверяет
  `pageSupported()`: либо это сам `dec.vin`, либо проксированная страница
  dec.vin — у неё в заголовке `dec.vin` или бренд `DEC.VIN`, либо (для
  CroxyProxy и его зеркал `croxyproxy.com`, `blockaway.net`) есть маркеры
  `html[__cpp]`, `__cpgenerated`, `__cpo=` в адресе и `<base href>` на dec.vin.
  На всех остальных страницах скрипт сразу выходит до проверки
  `settings.js`/`option-search.js`/`content-style.js` и ничего не пишет в
  консоль. Это важно, потому что динамический `decvin-proxy` матчит `*://*/*`
  на всех сайтах (Google Drive и т.п.).
- Работают: движок CroxyProxy и его белые метки/зеркала (`croxyproxy.com`,
  `croxyproxy.net`, `croxyproxy.rocks`, `croxy.network`, `croxy.org`,
  `blockaway.net`, `proxyium.com`, `proxypal.net`, `datatech.icu`,
  `hostless.club`, `dvprovider.icu`, `topsun.pw`, `stackfront.xyz`),
  Reflect4-хосты (`www-p.reaper.mx`, `www-proxy.formen.cc`,
  `www-proxy.hidester.one`, `www.energys.ir`) и ProxFree (`proxfree.com` —
  у него непрозрачный путь `/secure-link/...`, поэтому важно, что динамический
  скрипт больше не привязан к `/result.html`). Не работают прокси, которые
  ломают JS dec.vin или теряют query-параметр VIN (`ProxySite`, `hide.me`,
  `4everproxy` — «No VIN provided» / «Not decoded yet») и Google Translate.
- Список ссылок для пользователя лежит в `settings.json` → вкладка `dec.vin`
  → `spoiler` (`title`, необязательный `note`, `groups[].links[]`). `options.js` рисует
  нативный `<details class="spoiler">` со ссылками `target="_blank"
  rel="noopener noreferrer"`; `build.ps1` проверяет, что у спойлера есть
  заголовок и хотя бы одна https-ссылка с подписью. На дату проверки
  (17.12.2026) в спойлер включены перечисленные выше сервисы и зеркала.
- На странице прокси скрипт работает так же, как на родном dec.vin: панель
  поиска, подсветка совпадений, скрытие промо-блоков, мастер-переключатель.
  Выбор «включено/выключено» хранится в самом разрешении браузера, то есть
  действует на конкретном устройстве/профиле.

## Фото с bid.cars и галерея на dec.vin / bimmer.work

Действие **«Включить сохранение фото с bid.cars»** на вкладке bid.cars
запрашивает опциональные разрешения `*://*.bid.cars/*` (сайт и превью
`mercury.bid.cars`) и `https://pluto.bid.car/*` (полноразмерные оригиналы);
`background.js` регистрирует динамический content script `bidcars`
(`settings.js`, `content-style.js`, `auction.js`, `bidcars.js`) для
`*://*.bid.cars/*` и снимает его при отзыве разрешения `bid.cars`. Без
разрешения скрипт на bid.cars не работает. Пока выдано разрешение на pluto,
`background.js` держит динамическое DNR-правило `9001` (modifyHeaders:
`Referer: https://bid.cars/` для `||pluto.bid.car/`, resourceTypes
`xmlhttprequest`, `other`); без него CDN отвечает 403. Доступ к
`mercury.bid.cars` нужен для фоновой загрузки превью, если прямой запрос с CDN
не удался (например, на проксированных страницах dec.vin). При отключении
разрешения снимаются по одному; старое отдельное разрешение
`https://mercury.bid.cars/*` тоже отзывается. Если включён web-proxy
(`*://*/*`), он перекрывает bid.cars и pluto — сначала выключите web-proxy.

- `bidcars.js` вставляет кнопку **«Сохранить фото в SSAP Helper»** в начало
  `#productContainer` на страницах `/lot/...` (переживает перерисовку галереи
  через `MutationObserver`). По клику `auction.js` берёт
  VIN (URL/JSON-LD/title/поля `vin`), название, аукцион, дату, номер и URL лота,
  а также превью с `mercury.bid.cars`; `pluto.bid.car` заменяется на
  `mercury.bid.cars` для хранения (`fullPhotoUrl` восстанавливает оригинал по
  тому же пути), query отбрасывается, фото похожих лотов отсекаются по
  VIN, дубликаты убираются, сортировка по номеру, не больше 60 фото. Запись
  `VIN → { source: 'bid.cars', lotUrl, lotId, title, auction, date, photos,
  savedAt }` пишется в `chrome.storage.local` под ключом `auction_cars`
  (повторное сохранение перезаписывает, при > 500 записей удаляются старые).
  Хранятся URL, а не файлы, поэтому для показа нужен интернет.
- `decvin.js` (переключатель `decvin_auction`, по умолчанию включён) находит VIN
  из `?vins=`/URL/JSON-LD/полей `vin`, читает запись из `auction_cars` и
  вставляет блок `#roe-auction` сразу после секции `#content > .section`
  с заголовком `h3` «Vehicle photos» (между ней и Paint & interior); если
  такой секции нет — первым в `#contentBottom` (или `main`, `#app`, `.content`).
  В блоке: заголовок, аукцион, число фото, ссылка на лот, сетка миниатюр с
  `referrerpolicy="no-referrer"` и кнопка «Удалить». Блок переживает
  перерисовку `#contentBottom`, обновляется по `chrome.storage.onChanged` для
  `auction_cars` и скрывается при выключении `decvin_auction`, мастера dec.vin
  или общего мастера. Стили — `auction.js` (`GALLERY_CSS`), вставляются через
  `content-style.js` с id `roe-auction-style`.
- `bimmerwork.js` (переключатель `bimmerwork_auction`) находит VIN через
  `AUCTION.findVin` (URL/JSON-LD/title/`vin`-поля, строка таблицы с меткой
  `VIN`, значение `<input>`, текст страницы), читает запись из `auction_cars`
  и вставляет светлую карточку `#roe-auction.roe-auction-light` перед таблицей
  автомобиля (`.table-responsive`, у которой первая строка — `VIN`) только на
  вкладке Vehicle; если такой таблицы нет (вкладка Options), карточка не
  показывается. Карточка переживает перерисовку через
  `MutationObserver`, обновляется по `chrome.storage.onChanged`
  (`auction_cars`) и скрывается при выключении `bimmerwork_auction`, мастера
  bimmer.work или общего мастера.
- Общий жизненный цикл галереи на обеих страницах — `AUCTION.createAuctionController`:
  `decvin.js` и `bimmerwork.js` передают только выбор VIN/якоря/места вставки,
  опции галереи, обновление лот-ссылок и колбэки стилей; контроллер ведёт
  seq-защиту от гонок хранилища, удаление/переиспользование блока, наблюдатель
  DOM с дебаунсом и игнорированием собственных правок (галерея и
  `.roe-lot-link`) и синхронизацию лот-ссылок.
- Строка последних 7 символов VIN (`syncVinSuffixRow` / `setIdentity`):
  `decvin.js` добавляет в `.kv` блока Identification после строки `VIN` элемент
  `.kv-row[data-roe-vin-suffix]` с ячейками `.c`: «Последние 7 символов VIN» и
  значением `.c.mono` (последние 7 символов, например `C757373`). Строка
  идемпотентно обновляется/восстанавливается наблюдателем DOM, игнорируется
  наблюдателями как собственная правка и удаляется при выключении мастера
  dec.vin или общего мастера (переключатели поиска/фото её не скрывают).
- Кнопка лота рядом с VIN (`AUCTION.syncVinLotLink` / `clearVinLotLinks`):
  `decvin.js` добавляет её в `.vehicle-head .top-btns .mono` и
  `.kv-row .c.mono`, `bimmerwork.js` — в `<td>` строки `VIN` (светлый вариант
  `.roe-lot-link-light`). Если в записи есть `lotUrl` — «Лот на bid.cars ↗»,
  иначе «Найти в архиве bid.cars ↗» (поиск по архивным лотам bid.cars). Ссылки обновляются по
  `chrome.storage.onChanged` и удаляются при выключении переключателя/мастера.
- Клик по миниатюре открывает встроенный lightbox (`.roe-lightbox` внутри
  блока): полноэкранный просмотр с кнопками ‹ ›, стрелками ← →, свайпом,
  полосой миниатюр, счётчиком «N / M» и закрытием по Esc / фону / ×. В
  `showIndex` главный `<img>` сначала показывает превью из сетки, а при наличии
  `fallback` просит `fullPhotoUrl(превью)` (`https://pluto.bid.car/...`) через
  `AUCTION_LOADER.resolve`; загрузчик шлёт `roe:fetch-image`, `background.js`
  отдаёт data-URL оригинала, и картинка подменяется, пока превью видно как
  заглушка. Если оригинала нет/запрос не удался, остаётся превью. Колесо мыши
  (`wheel`, `passive: false`) меняет масштаб 1×–5× с шагом 1.25 вокруг курсора
  (`translate/scale`, `overflow: hidden` у сцены); при масштабе >1 фото можно
  перетаскивать мышью (`mousedown` + `mousemove`/`mouseup` на `window`), масштаб
  и сдвиг сбрасываются при смене фото и закрытии.
  Клавиатурный обработчик висит на `window` в capture-фазе, чтобы не срабатывали
  горячие клавиши страницы; фокус замыкается внутри окна, прокрутка страницы
  блокируется классом `roe-auction-lock`; `section._roeGalleryCleanup` снимает
  обработчики при перерисовке/удалении галереи.
- На проксированных страницах dec.vin (CroxyProxy и др.) сервис-воркер прокси
  перехватывает запросы картинок и получает Cloudflare-челлендж с IP прокси
  (403). Поэтому общий загрузчик `AUCTION.createPhotoLoader()` (его создают
  `decvin.js` и `bimmerwork.js`) при `isProxyPage()` или ошибке загрузки фото
  шлёт `background.js` сообщение `roe:fetch-image`; service worker проверяет URL
  (`https://mercury.bid.cars/...` или `https://pluto.bid.car/...` с расширением
  jpg/jpeg/png/webp, без query/порта/учётных данных), скачивает файл с
  `credentials: 'omit'` и `referrerPolicy: 'no-referrer'` (лимит 4 МБ, таймаут
  15 с) и возвращает `data:`-URL. Для pluto DNR-правило подставляет Referer
  bid.cars. Загрузчик
  подменяет `src` на data-URL, а `href` ссылки — на `blob:`-URL; результаты
  кэшируются в памяти страницы, одинаковые URL запрашиваются один раз.
- `auction.js` — общий модуль: `normalizeVin`, `extractVins`, `vinFromUrl`,
  `findVin`, `extractBidCars`, `normalizePhotoUrl`, `fullPhotoUrl`,
  `getAll/getByVin/saveCar/removeCar`, `createPhotoLoader`,
  `createAuctionController`, `createGallery` (тема `light` для bimmer.work).

## Блокировка рекламы

`filters/realoem.txt` — экспорт правил из uBlock, `filters/extra.txt` — ручные
дополнения. `build.ps1` объединяет все `filters/*.txt` и оставляет в
`filters.css` только рекламные селекторы, чтобы переключатели не пересекались:
промо и деклаттеринг живут в `site.css`. CSS-правила косметические; сетевую
блокировку делает отдельный ruleset `rules/ads.json` (`declarativeNetRequest`).
CSS вставляет `gate.js`, а не манифест, — иначе функцию нельзя было бы
выключить на лету.

### Пустые места от рекламы

realoem.com крутит рекламу через AdThrive (Raptive). Его слоты — это
`#AdThrive_Header_1_tablet`, `#AdThrive_Below_Post_1_tablet`,
`#AdThrive_Footer_1_tablet` и т. п. с зарезервированной высотой
(`min-height: 250px`, `margin: 10px 0`, фиксированный футер 90px) и рейлы
`div.gad-right` 300×600. Ваш экспорт содержит только кастомные
`#realoem-com_incontent_mrec_*`, а общие правила AdThrive uBlock берёт из своих
стандартных списков — поэтому он пустоты убирает, а «голый» экспорт нет.

Эти общие правила лежат в `filters/extra.txt` (8 штук): `.adthrive-ad`,
`.adthrive-ad-cls`, `[id^="AdThrive_"]`, `.adthrive-video-stickyoutstream`,
`div.gad-right`, `div.gad-left`, `div.gad-tall-right`, `div.gad-tall-left`.
Они скрывают слот целиком, вместе с его `min-height` и отступами, поэтому
страница схлопывается. На проверке живой главной высота документа упала
с 1796 до 1135 px, на странице `showparts` — с 6935 до 5228 px; пустых блоков
не осталось.

Если на какой-то странице пустое место всё же осталось, найдите в DevTools
контейнер с заданной высотой и добавьте его селектор в `filters/extra.txt`
(формат uBlock: `realoem.com##селектор`), затем пересоберите.

### Поздние объявления и подмена классов AdThrive

AdThrive не просто вставляет слоты после загрузки — он ещё и маскирует их
атрибуты. В DOM у слота классы вида `harzsgqwhv…`, а JavaScript самой страницы
(через пропатченные геттеры) видит привычные `.adthrive-ad` / `#AdThrive_*`.
CSS видит только маскированные имена, поэтому любые правила по классам/id
такой слот не скрывают. Изолированный мир content script'а тоже видит
маскированные имена — именно поэтому правила по `.adthrive-ad` не срабатывали.

Поэтому `ads.js` объявлен в манифесте с `"world": "MAIN"`: он работает в
контексте страницы, где имена читаются нормально, и закрывает слоты
принудительным inline `display: none !important`, который каскад уже не
перебьёт. Дополнительно работает геометрическая страховка: пустые
светло-серые блоки типовых рекламных размеров (300×250, 728×90, 300×600 и
т. п.) скрываются, даже если имена поменяются снова.

`MutationObserver` плюс проверки раз в секунду первые 40 секунд ловят и
первичную вставку, и поздние refresh'и. Если в обёртке есть реальный контент
(текст, картинки, таблица, ссылки), скрывается только рекламный блок.

Проверено на живой странице: слот, принудительно показанный заново, снова
скрывается; фейковая обёртка с маскированным классом 300×250 скрывается; блок
«текст + реклама» остаётся видимым, а рекламный iframe внутри — нет.

## Сетевая блокировка

`rules/ads.json` — статический ruleset `declarativeNetRequest`. Он блокирует
запросы к `adthrive.com` / `adthrive.net`, `doubleclick.net`,
`googlesyndication.com`, `googleadservices.com` и доменам `rapt-i-*.net`,
если запрос инициирован `realoem.com` (`initiatorDomains`). Поэтому реклама
не только скрывается, но и не загружается.

Косметика остаётся нужной: `filters.css` и `ads.js` убирают уже отрисованные
блоки, серые плейсхолдеры и промо, которые DNR не трогает.

## Отчёт о рекламе

На странице настроек `options.html` есть кнопка «Скопировать отчёт о рекламе».
Она отправляет сообщение `roe:report` в `gate.js`; тот сканирует видимые блоки
типовых рекламных размеров и рекламные iframe и возвращает текст: URL,
viewport, текущие переключатели и до 40 кандидатов с тегом/классом, размером,
`min-height`, фоном и `src` iframe. Страница настроек копирует отчёт в буфер
обмена — его можно прислать разработчику, чтобы добавить пропущенный случай в
`filters/extra.txt` или `ads.js`.

## Минимализм

`site.css` убирает всё, что не относится к каталогу:

- баннер с призывом поддержать сайт, кнопки **Sign In / Donate / Go Ad Free**
  и модалки донатов;
- колонку **Shop at KOED BMW** в таблице деталей (только если она есть);
- пустую правую колонку: `.tbl` перестаёт быть таблицей, контент
  ограничивается шириной 960 px и центрируется;
- строку «Information from your device…» в подвале.

Рекламные слоты, серые плейсхолдеры и рейлы остаются за `filters.css` и
`ads.js`. На странице настроек всё это — один переключатель «Блокировка
рекламы»: `gate.js` вставляет или удаляет оба `<style>`, а `ads.js`
при выключении восстанавливает слоты.

Классы у кнопки «Go Ad Free» на сайте случайные (обфускация против
блокировщиков), поэтому она скрывается по `href` — `a[href*="/bmw/membership"]`,
аналогично `/bmw/donate` и `/bmw/login`.

Проверено на живой странице `showparts`: высота документа 6935 → 5077 px,
серые слоты, кнопки и пустая колонка исчезли, таблица деталей осталась
ровной (10 колонок в шапке и в строках).

Обновление списка:

1. Экспортировать правила из uBlock в `filters/realoem.txt` (перезаписать).
2. Запустить `build.ps1` и перезагрузить расширение.

`filters/extra.txt` при этом не трогается: он подмешивается при каждой сборке.

Что поддерживается и что нет:

- `##селектор` и `#@#селектор` (исключение) — переносятся в CSS;
- `#?#`, `##+js(...)`, `:has-text()`, `:xpath()` и т. п. — CSS так не умеет,
  `build.ps1` пропускает их с предупреждением;
- сетевые правила (`||domain^`, `$script`, `$image` и др.) — из экспорта не
  конвертируются автоматически: базовый ruleset лежит в `rules/ads.json` и
  правится вручную.

CSS и `ads.js` остаются косметикой: они убирают уже загруженное и промо,
которое не относится к рекламным сетям. Запросы к AdThrive/Google Ads при
этом блокируются на сетевом уровне. Часть правил списка не про рекламу:
`h2`, `div.faq`, `a.fp-sign-in`, `span.fp-sign-in-hint` и подобные убирают
ещё и элементы самого сайта (заголовки, FAQ, вход) — так было в экспорте.

`ads.js` и `content.js` объявлены с `"world": "MAIN"`: AdThrive маскирует
классы/id слотов, а `window.SSAP` должен быть доступен из консоли страницы.

## Почему `world: "MAIN"`

Песочница изолированного мира скрыла бы `window.SSAP` от консоли страницы, и
описанная в основном README отладка (`SSAP.options.debug()`,
`SSAP.config.joiner = …`) перестала бы работать. `MAIN` запускает скрипт в
контексте страницы — как обычный скрипт страницы. Сеть скрипт не трогает,
так что изоляция ему не нужна. Требуется Chrome 111+.

## Ограничения

- CSS по-прежнему вставляется тегом `<style>` из кода. Если сайт когда-нибудь
  включит строгий `style-src` CSP, стили придётся вынести в
  `content_scripts.css`.
- `tests/content.test.html` грузит `../content.js` напрямую; расширение
  для этого теста не требуется.
- `decvin.js` привязан к текущей разметке dec.vin (`.eq-row`, `.c.code`,
  `.eq-group`, `.eq-kind`, `#contentBottom`); при редизайне сайта селекторы
  нужно обновить. Поиск фильтрует только список оборудования, таблицы
  Identification и Paint & interior не затрагиваются.
- Работа через прокси требует выданного разрешения «читать и изменять все
  данные на всех сайтах» (Chrome не умеет выдавать доступ по диапазонам IP).
  После согласия динамический скрипт регистрируется на `*://*/*` (кроме
  `*.dec.vin`) и на каждой странице быстро выходит, если это не dec.vin.
  Прокси, которые ломают загрузку опций или теряют VIN в query, не
  поддерживаются. Опознание проксированной страницы — заголовок/бренд
  dec.vin, для Croxy ещё `__cpp` / `__cpo` и `base` на dec.vin; если прокси
  изменит разметку или схему, понадобится правка `background.js` или
  `pageSupported()`. Белые метки Reflect4/CroxyProxy появляются и закрываются,
  поэтому список ссылок в спойлере — проверенный срез на дату, а не гарантия
  навсегда.
