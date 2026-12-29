# SSAP Helper

Расширение Chrome (Manifest V3) для [realoem.com](https://www.realoem.com),
[dec.vin](https://dec.vin) и [bimmer.work](https://bimmer.work), а также
автономный справочник поколений BMW для рынка США.

Расширение работает локально: настройки хранятся в `chrome.storage.sync`,
реклама блокируется правилами `declarativeNetRequest` и косметикой в браузере,
справочник поколений лежит внутри расширения и не делает сетевых запросов.
Фото лотов bid.cars сохраняются по VIN в `chrome.storage.local` и показываются
на страницах декодеров dec.vin и bimmer.work.

## Возможности

### realoem.com

#### `partxref` — группировка по рынку

На странице применимости детали записи идут одним плоским списком, и приходится
глазами выискивать, какие версии — американские, а какие — для остальных рынков.
Расширение разбирает список и строит вместо него две таблицы:

- **US Models** — записи рынка `USA`, с меткой серии и пометкой `LCI` / `Pre-LCI`;
- **Other Markets** — все остальные рынки, по умолчанию свёрнута.

Колонки: *Trim, Body, Engine, Trans, Market, Link* (*Trans* показывается, только
если данные о коробке присутствуют). Есть сортировка по клику или с клавиатуры
(Enter/Space) на заголовок, подсветка американских строк, кликабельные ссылки на
детали, сворачивание таблиц по заголовкам-кнопкам (`aria-expanded`). Кнопки над
таблицами — настоящие `<button>` с видимым фокусом и `aria-live`-статусом
копирования:

- **show original** — вернуться к исходному виду страницы (и обратно);
- **copy table** — скопировать верхнюю таблицу как TSV для Excel / Google Sheets.

Группировка запускается и при поздней подгрузке списка (`MutationObserver`), и
не срабатывает в детальном просмотре с другой структурой списка.

#### Коды опций отображаются текстом

Коды опций (`S202A`, `S206A`, …) на странице комплектации оформлены ссылками:
случайный клик уводит со страницы, а при копировании текста ссылки превращаются
в мусор. Расширение заменяет ссылки (`a.opt-code`, `a[href*="/options?code="]`)
обычным текстом с сохранением кода; хвосты `=No` / `=Yes` остаются на месте.
Замена работает и для таблицы, дорисовываемой после загрузки.

#### Копирование «For vehicles with»

У каждого блока «For vehicles with» появляется кнопка-иконка копирования. Она
собирает **только опции со значением `Yes`** в строку вида:

```
For vehicles with "Adaptive Headlights (S524)" and "LED light elements (S5AK)" options!
```

- одна опция — `option!`, несколько — `options!`;
- две опции — `"A" and "B"`, три и больше — `"A", "B" and "C"`;
- связки `and`/`or` сохраняются: альтернативы выводятся через `or`, группы
  внутри альтернативы — через `and` и берутся в скобки:
  `"A" and ("B" or "C")`, `("A" and "B") or "C"`;
- код выводится без завершающей `A` (`S524A → S524`);
- общая опция чертежа (блок без привязки к позиции до первой детали) ставится
  первой — она относится ко всем номерам;
- `Yes` подсвечивается зелёным, `No` — красным;
- после копирования иконка на 1,6 с меняется на зелёную галочку.

#### Блокировка рекламы и минимализм

- **Сеть**: `rules/ads.json` (`declarativeNetRequest`) режет запросы к AdThrive
  (Raptive), Google Ads и `rapt-i-*.net`, инициированные `realoem.com`.
- **Косметика**: `ads.js` (MAIN world) и `filters.css` скрывают слоты, серые
  плейсхолдеры и рейлы, включая обёртки, которые AdThrive вставляет с задержкой
  и маскирует случайными классами.
- **Минимализм**: `site.css` убирает баннер поддержки, кнопки Sign In / Donate /
  Go Ad Free, колонку KOED и пустую правую колонку, ограничивает контент 960 px.
- **Отчёт о рекламе**: кнопка на вкладке realoem.com копирует список видимых
  рекламных блоков (URL, размеры, `min-height`, фон, `src` iframe) для сообщения
  о пропуске.

### dec.vin — поиск по опциям и промо-блоки

На странице результата (`result.html`) над списком заводского оборудования
появляется панель **«Поиск по опциям»** в тёмном стиле сайта: поле ввода,
счётчик, кнопка × и `Esc` для очистки, сообщение «Ничего не найдено по фильтру».
Поиск работает по коду и названию (`S522`, `522`, `S 522` или часть описания),
лучшие совпадения подсвечиваются синим фоном с полосой слева, а найденный
фрагмент кода/названия внутри строки выделяется `<mark class="roe-dv-match">`
(без учёта регистра и с нормализацией пробелов/дефисов); пустые группы и
разделы скрываются. Панель открывается с фокусом в поле поиска (если на
странице не был активен другой ввод), а клавиши `/` и `Ctrl+K` (или `Cmd+K`)
фокусируют его в любой момент; `/` внутри полей ввода не перехватывается.
Панель переживает перерисовку списка и скрывается при печати; при выключении
настройки удаляется вместе со стилями и классами.

Переключатель **«Блокировка рекламы»** убирает промо-блоки «BMW / MINI
manufacturer service history» (`#mileagePromo`) и «EpicVIN VEHICLE HISTORY»
(`#epicvinPromo`) на лету.

#### Работа через web-proxy

Если dec.vin открыт через прокси (например, `croxy.org` / CroxyProxy), страница
приходит с чужого адреса: `https://<ip>/result.html?...&__cpo=...`, у ProxFree —
непрозрачный `/secure-link/...`. Кнопка **«Включить работу через web-proxy»** на
вкладке dec.vin запрашивает необязательный доступ ко всем сайтам, после чего
`background.js` регистрирует динамический content script `decvin-proxy`
(`*://*/*`, кроме `*.dec.vin`, файлы `settings.js`, `content-style.js`,
`option-search.js`, `auction.js`, `decvin.js`). Если сохранённая регистрация устарела
(например, остался старый список без `option-search.js`), service worker
снимает её и регистрирует заново. `decvin.js` до проверки модулей вызывает
`pageSupported()` и сразу выходит на чужих страницах (Google Drive и т.п.), не
засоряя консоль; работает только там, где страница опознана как dec.vin
(заголовок/бренд `DEC.VIN`, а для Croxy — маркеры прокси и `<base href>` на
dec.vin). Повторное нажатие отзывает разрешение. Под кнопкой — спойлер **«Веб-прокси, с которыми
работает расширение»** со ссылками на проверенные сервисы: зеркала CroxyProxy,
BlockAway, Proxyium, ProxyPal, Reflect4-хосты, ProxFree и другие.

### bimmer.work — поиск опций, компактный вид и чистка промо

#### Поиск по опциям

На вкладке **Options** над таблицей опций появляется панель **«Поиск по
опциям»** в светлом стиле bimmer.work (Bootstrap/bimmer.work: карточка
`#f8f9fa`, белое поле с рамкой `#ced4da`, фокус `#47ABFF`, системный шрифт).
Логика и разметка общие с dec.vin (`option-search.js`): фильтр по коду и
названию (английскому и немецкому), счётчик «Показано: X из Y», очистка × и
`Esc`, подсветка лучших совпадений и найденного фрагмента кода/названия
(`<mark class="roe-dv-match">`), пустое сообщение. Пока фильтр активен,
не-опционные строки таблицы (баннеры, реклама) скрываются; панель скрыта при
печати и удаляется при выключении настройки.

#### Блокировка рекламы

На странице декодера (`/vin/<hash>/`, вкладка Vehicle) скрываются:

- блок `#epic_report` с «Great news: There may be additional records for your
  vehicle!» и его строка таблицы;
- строка «Donate to bimmer.work, to keep this service online!»;
- строка Mileage «Show mileage of this vehicle» (ссылка на EpicVIN).

На вкладке **Options** скрываются баннер **OEM NAVIGATIONS**
(`oemnavigations.com`) и строка-ссылка **«Get a detailed car report instantly!»**
(`carvertical.deal`) вместе с их строками таблицы. Всё сделано CSS-правилами
(`#epic_report`, `tr:has(...)`) и применяется на лету.

#### Компактное отображение опций

Переключатель **«Компактное отображение опций»** включает всё компактное
оформление вкладки Options:

- скрывает картинки опций (`/image/options/…`) вместе с их ячейками;
- оставляет у описания только английское название: немецкая строка после
  второго `<br>` оборачивается в `span.roe-bw-de` и скрывается;
- выводит код и название в одной строке (первый `<br>` скрывается, у кода
  отступ `margin-right: 0.75em`).

При выключении возвращаются картинки, немецкий текст и исходная многострочная
раскладка.

#### Фото с аукциона bid.cars

Переключатель **«Фото с аукциона bid.cars»** (`bimmerwork_auction`) показывает
для VIN сохранённые с bid.cars фото только на вкладке **Vehicle**: светлая
карточка `.roe-auction-light` вставляется перед таблицей автомобиля
(`.table-responsive` с первой строкой `VIN`; на вкладке Options такой таблицы
нет, поэтому карточка не показывается). VIN определяется через
`AUCTION.findVin` (URL, JSON-LD, `<title>`, поля с `vin`, строка таблицы с
меткой `VIN`, значение `<input>`, текст страницы). Карточка использует тот же
lightbox и `AUCTION.createPhotoLoader()` для фоновой загрузки фото при ошибке
прямого запроса; обновляется по `chrome.storage.onChanged` (`auction_cars`) и
скрывается при выключении `bimmerwork_auction`, мастера bimmer.work или общего
мастера.

### bid.cars и фото на dec.vin и bimmer.work

На вкладке **bid.cars** в настройках действие **«Включить сохранение фото с
bid.cars»** запрашивает опциональные разрешения `*://*.bid.cars/*` (покрывает
сайт и поддомен `mercury.bid.cars` с превью) и `https://pluto.bid.car/*`
(полноразмерные оригиналы). Пока разрешение на bid.cars выдано, `background.js`
регистрирует динамический content script `bidcars` (`settings.js`,
`content-style.js`, `auction.js`, `bidcars.js`) для `*://*.bid.cars/*`; при
отзыве разрешения скрипт снимается. Пока выдано разрешение на `pluto.bid.car`,
`background.js` держит динамическое правило `declarativeNetRequest`, которое
добавляет `Referer: https://bid.cars/` к запросам `pluto.bid.car` из
service worker — без него CDN отдаёт 403. Доступ к `mercury.bid.cars` нужен для
фоновой загрузки превью, если прямой запрос не удался (например, на
проксированных страницах dec.vin — см. ниже).

На странице лота bid.cars над галереей появляется кнопка **«Сохранить фото в
SSAP»** (`bidcars.js`):

- `auction.js` разбирает страницу лота: VIN (URL, JSON-LD `vehicleIdentificationNumber`,
  `<title>`, поля с `vin` в классе/id), название, аукцион (IAAI / Copart /
  Manheim), дату, номер лота, канонический URL лота и фото с `mercury.bid.cars`
  (превью 640 px). Полноразмерные ссылки `pluto.bid.car` заменяются на зеркало
  `mercury.bid.cars` для хранения, query отбрасывается, фото похожих лотов
  отфильтровываются по VIN, дубликаты убираются, сортировка по номеру фото,
  не больше 60 фото;
- запись `VIN → { source: 'bid.cars', lotUrl, lotId, title, auction, date,
  photos, savedAt }` пишется в `chrome.storage.local` под ключом `auction_cars`;
  повторное сохранение того же VIN перезаписывает запись, при больше 500
  записях удаляются самые старые. Хранятся именно URL фото (файлы не
  скачиваются), поэтому для показа нужен интернет;
- кнопка показывает состояние «Сохранить фото в SSAP Helper» / «Обновить фото в SSAP Helper
  · N» / «Сохранено: N фото ✓» или ошибку, если VIN/фото не найдены; после
  перерисовки галереи кнопка возвращается через `MutationObserver`.

На dec.vin (`decvin.js`, переключатель **«Фото с аукциона bid.cars»** —
`decvin_auction`): после определения VIN (из `?vins=`/URL, JSON-LD или полей
`vin` на странице) под секцией **Vehicle photos** (между ней и Paint &
interior; если секции нет — первым в `#contentBottom`) появляется блок
**«Фото с аукциона»** — название, аукцион, число фото, ссылка «Открыть лот ↗»,
сетка миниатюр (`referrerpolicy="no-referrer"`, `mercury.bid.cars`) и кнопка
«Удалить» (удаляет запись из локальной базы). Клик по миниатюре открывает
просмотр на весь экран: стрелки ‹ ›, клавиши ← →, свайп на телефоне, полоса
миниатюр, счётчик «N / M», закрытие по Esc, клику по фону или кнопке ×; при
открытии блокируется прокрутка страницы. Колесо мыши приближает и отдаляет фото
(от 1× до 5×) вокруг курсора, увеличенное фото можно перетаскивать мышью для
просмотра деталей; при смене фото масштаб сбрасывается. В полноэкранном просмотре показывается
превью, а затем подгружается полноразмерный оригинал `pluto.bid.car`
(2576×1879 у типового лота) через `background.js`; если разрешение на
`pluto.bid.car` не выдано или загрузка не удалась, остаётся превью. Блок
переживает перерисовку
`#contentBottom`, обновляется при изменении `auction_cars` в
`chrome.storage.local` и скрывается при выключении `decvin_auction`,
мастер-переключателя dec.vin или общего мастера.

В блоке **Identification** на dec.vin сразу после строки `VIN` появляется строка
**«Последние 7 символов VIN»** со значением из последних 7 символов VIN
(например, `C757373` для `WBAFR9C55BC757373`). Строка восстанавливается при
перерисовке блока и скрывается при выключении мастера dec.vin или общего мастера.

Рядом с VIN в декодерах появляется кнопка на bid.cars: на dec.vin — возле VIN
в шапке (`.vehicle-head .top-btns .mono`) и в строке «Identification»
(`.kv-row .c.mono`), на bimmer.work — в строке `VIN` таблицы автомобиля.
Если для VIN сохранён лот, кнопка называется **«Лот на bid.cars ↗»** и ведёт на
`lotUrl` из локальной записи; если лота в базе нет — **«Найти в архиве bid.cars ↗»**
со ссылкой на поиск по архиву bid.cars
(`https://bid.cars/en/search/archived/results?search-type=typing&query=<VIN>`). Кнопка
обновляется при изменении `auction_cars` (удалили запись — станет поиском) и
скрывается вместе с выключением переключателя фото/мастера.

Напрямую на dec.vin фото грузятся с `mercury.bid.cars` обычными `<img>` с
`referrerpolicy="no-referrer"`. На страницах, открытых через CroxyProxy и
подобные веб-прокси, сервис-воркер прокси перехватывает запросы картинок и
отправляет их через свой IP, где CDN отвечает Cloudflare-челленджем (403).
Для этого общий загрузчик `AUCTION.createPhotoLoader()` (его используют
`decvin.js` и `bimmerwork.js`) при `isProxyPage()` или ошибке загрузки фото
просит `background.js` сообщением `roe:fetch-image` скачать картинку напрямую:
service worker проверяет, что URL — `https://mercury.bid.cars/...` или
`https://pluto.bid.car/...` с расширением jpg/jpeg/png/webp, скачивает её с
`credentials: 'omit'` и `referrerPolicy: 'no-referrer'` (лимит 4 МБ, таймаут
15 с) и возвращает `data:`-URL; для pluto действует DNR-правило с
`Referer: https://bid.cars/`. Загрузчик подменяет `src` картинки на data-URL, а
ссылку на фото — на `blob:`-URL (кэш в памяти страницы), чтобы клик по фото
тоже открывал изображение. Этим же путём lightbox получает полноразмерные
оригиналы.

### Поколения BMW — справочник версий для рынка США

Кнопка **«Поколения BMW»** в popup открывает отдельную страницу расширения
`generations.html` — справочник версий BMW для рынка США. Исходные данные
лежат в `chrome-ext/tools/bmw_generations/`, а скрипт
`chrome-ext/tools/generate_generations.py` собирает из них
`chrome-ext/generations-data.js` (105 поколений, 443 версии, 173 группы,
модельные годы США 1975–2026). Готовый файл лежит внутри расширения.
Мощность указана в американских hp (SAE net) и кВт, крутящий момент — в Н·м
или lb-ft. В колонке трансмиссии через «/» перечислены все КПП, которые
предлагались для этой версии в США; ограничения по годам или кузову указаны
в примечании.

На странице есть поиск по модели, двигателю, шасси и примечаниям; фильтр по
модельному году США и чипы серий (1–8, X, XM, Z4, i, M); группировка по
поколениям и фазам Pre-LCI / LCI; переключатель метрических/имперских единиц
момента (запоминается в `localStorage`); экспорт отфильтрованного списка в CSV
(`;`, UTF-8 с BOM, корректное экранирование) и печать. Найденные фрагменты в
видимых строках и заголовках групп подсвечиваются `<mark class="roe-dv-match">`
через общий помощник из `option-search.js` (безопасный `textContent`,
нормализация регистра/пробелов/дефисов); подсветка очищается при смене или
сбросе запроса и сохраняется при переключении единиц. Поле поиска
фокусируется клавишами `/` и `Ctrl+K` (`Cmd+K`), `/` внутри других полей не
перехватывается. Тема (светлая/тёмная) синхронизируется с настройками
расширения через `theme.js`.

## Установка

Расширение опубликовано в Chrome Web Store:
[SSAP Helper](https://chromewebstore.google.com/detail/ssap-helper/ebanfhgaghdhdeoikppkonfppiogkipl).

Для ручной установки из исходников:

1. Открыть `chrome://extensions/`.
2. Включить **Режим разработчика**.
3. **Загрузить распакованное расширение** → выбрать папку `chrome-ext`.
4. Открыть любую страницу `realoem.com/bmw/...` (`showparts` или `partxref`),
   страницу результата dec.vin (`result.html?vins=<VIN>`) или bimmer.work.
   Справочник поколений открывается из popup кнопкой **«Поколения BMW»**.

Для сборки одного файла: `chrome-ext/pack.ps1` (ZIP) или
`chrome-ext/pack.ps1 -Crx` (дополнительно подписанный CRX) — результат в
`dist/`. Для загрузки в Chrome Web Store: `chrome-ext/pack.ps1 -Store` —
собирает `dist/SSAP-Helper-<версия>-store.zip` без `update_url` (обновлениями
управляет Store) и проверяет, что описание в манифесте не длиннее 132
символов. Материалы для карточки Store и политика конфиденциальности лежат в
`store/`. `pack.ps1` собирает runtime-файлы по манифесту и ссылкам HTML,
включая `generations.html`, без `build.ps1`, `pack.ps1`, `src/`, `tests/`,
`tools/` и README.

## Меню и настройки

Клик по иконке открывает popup:

- мастер-переключатель **«Включено»** — все функции расширения;
- четыре компактных мастер-переключателя площадок **realoem.com**, **dec.vin**,
  **bimmer.work**, **bid.cars** (`realoem_master`, `decvin_master`,
  `bimmerwork_master`, `bidcars_master`): пишут в `chrome.storage.sync`,
  синхронизируются с одноимёнными переключателями в настройках и блокируются
  при выключенном общем мастере;
- кнопка **«Поколения BMW»** — открывает `generations.html`;
- кнопка **«Настройки»** — открывает `options.html`; если активна вкладка
  `realoem.com`, `dec.vin`, `bimmer.work` или `bid.cars`, сразу открывается
  нужная вкладка
  настроек (`options.html?tab=…`), на остальных страницах — обычная страница
  параметров;
- `Esc` закрывает popup.

Страница настроек разделена по вкладкам площадок: **realoem.com**, **dec.vin**,
**bimmer.work** (список вкладок и ключи задаются в `settings.json`). В начале
каждой вкладки есть собственный мастер-переключатель **«Включено на <сайт>»** —
можно полностью выключить функции одной площадки, не трогая остальные и не
сбрасывая их настройки. Общий мастер «Включено» гасит все площадки.

| Вкладка | Переключатели / действия |
| --- | --- |
| **realoem.com** | «Блокировка рекламы», «Группировка по рынку», «Коды опций отображаются текстом», «Копирование «For vehicles with»», «Подсветка Yes / No»; действие «Скопировать отчёт о рекламе» |
| **dec.vin** | «Поиск по опциям», «Блокировка рекламы», «Фото с аукциона bid.cars»; действие «Включить работу через web-proxy» и спойлер со ссылками на прокси |
| **bimmer.work** | «Поиск по опциям», «Блокировка рекламы», «Компактное отображение опций», «Фото с аукциона bid.cars» |
| **bid.cars** | «Кнопка «Сохранить фото в SSAP Helper» на странице лота»; действие «Включить сохранение фото с bid.cars» (запрос опционального доступа к `bid.cars`) |

Ключи настроек в `chrome.storage.sync`: `master`, `realoem_master`, `clean`,
`xref`, `delink`, `copy`, `highlight`, `decvin_master`, `decvin_search`,
`decvin_clean`, `decvin_auction`, `bimmerwork_master`, `bimmerwork_search`,
`bimmerwork_clean`, `bimmerwork_compact`, `bimmerwork_auction`, `bidcars_master`,
`bidcars_save`.

Кнопка **«Сбросить настройки»** в шапке рядом с переключателем темы возвращает
все переключатели к `defaults` из `settings.js` (записывает их в
`chrome.storage.sync`). Она
неактивна, пока всё на значениях по умолчанию; для защиты от случайного клика
первое нажатие просит подтверждение («Подтвердить сброс»), которое действует
3 секунды. Тёмная тема и разрешения web-proxy/bid.cars сброс не затрагивают.

В шапке страницы настроек (и на странице поколений) есть переключатель
**«Тёмная тема»** — тема применяется к настройкам, popup и справочнику
поколений; выбор хранится в `chrome.storage.sync` (ключ `theme`) и дублируется
в `localStorage` (`ssap_theme`), а `theme.js` ставит `data-theme` до первой
отрисовки.

Настройки переживают перезапуск браузера. Блокировка рекламы, сворачивание
таблиц, поиск на dec.vin/bimmer.work и компактный вид bimmer.work применяются
на лету. Смена функций каталога realoem.com и мастер-переключателя
`realoem.com` перезагружает вкладку — построенные таблицы и заменённые ссылки
не откатить; на dec.vin и bimmer.work переключатели применяются без перезагрузки.

## Сборка

```powershell
powershell -ExecutionPolicy Bypass -File chrome-ext/build.ps1
```

Скрипт собирает:

- `content.js` из модулей `chrome-ext/src/common.js`, `src/market.js`,
  `src/showparts.js` (склеивает в один IIFE и оборачивает проверкой
  `data-roe-catalog`, публикуя `data-roe-*` флаги);
- `ad-sizes.js` и `ad-sizes-main.js` из `src/ad-sizes.js` — две копии под
  разными именами, потому что Chromium дедуплицирует одинаковые пути
  content-скриптов между изолированным и MAIN-мирами;
- `settings.js` из `settings.json` (единый источник схемы, вкладок и
  `masterKey`);
- `filters.css` из `filters/*.txt` (только рекламные косметические правила);
- `styles.js` с текстом `filters.css` + `site.css`.

`build.ps1` проверяет схему `settings.json` (обязательные `master`, `cssKey`,
`catalog`, уникальные вкладки и `masterKey`, каждый ключ ровно в одной вкладке)
и сверяет константы `VERSION` в `src/common.js` и `decvin.js` с версией из
`manifest.json`. Подробности — в [`chrome-ext/README.md`](chrome-ext/README.md).

Данные справочника поколений перегенерируются из встроенного набора
`chrome-ext/tools/bmw_generations/`:

```powershell
python chrome-ext/tools/generate_generations.py
python chrome-ext/tools/generate_generations.py --check
```

## Тесты

```powershell
powershell -ExecutionPolicy Bypass -File chrome-ext/tests/run.ps1
```

Проверяются:

- `tests/content.test.html` — парсинг и форматирование опций, кнопки и
  копирование, `partxref`, динамическая подгрузка, защита от повторного init;
- `tests/showparts-no-yes.test.html` — блоки «For vehicles with» только с
  `=No` не дают кнопок и не пишут ошибок в консоль;
- `tests/option-search.test.html` — юнит-тесты чистых функций поиска опций
  (`normalize`, `digits`, `rank`, `best`) и DOM-подсветки (`highlight`,
  `clearHighlights`, регистр, несколько вхождений, нормализация пробелов,
  безопасность HTML);
- `tests/toggles.test.html` — CSS-переключатели, `ads.js`, восстановление
  скрытого, отчёт о рекламе; вариант `?raf=off` проверяет запасной `setTimeout`
  для `sweepPlaceholders`, когда `requestAnimationFrame` не вызывается;
- `tests/gate-site.test.html` — мастер-переключатель `realoem.com` в `gate.js`;
- `tests/gate-race.test.html` — при медленном `chrome.storage` `gate.js` метит
  `data-roe-ready=pending`, а `content.js`/`ads.js` ждут готовности и не
  работают по отсутствующим атрибутам (для включённого и выключенного каталога);
- `tests/decvin.test.html` — поиск опций, счётчик, очистка, перерисовка,
  промо-блоки, мастер-переключатели, галерея фото с аукциона (вставка,
  перерисовка, удаление записи, переключатель `decvin_auction`), строка последних
  7 символов VIN в блоке Identification, кнопка лота рядом с VIN (лот / поиск / скрытие);
- `tests/auction.test.html` — `auction.js`: нормализация VIN, извлечение VIN из
  URL/JSON-LD/таблицы/поля ввода/текста, фото bid.cars (pluto → mercury, фильтр
  по VIN, сортировка), сохранение/чтение/удаление в `chrome.storage.local`,
  загрузчик фото с кэшем (включая полноразмерные `pluto.bid.car`), разметка
  галереи и lightbox с загрузкой оригинала, зум колесом и перетаскиванием,
  общий контроллер галереи
  (`createAuctionController`: включение/выключение, переиспользование,
  лот-ссылки);
- `tests/bidcars.test.html` — кнопка «Сохранить фото в SSAP Helper» на странице лота
  bid.cars, сохранение VIN и фото по клику, состояния кнопки, возврат после
  перерисовки, выключение мастер-переключателями;
- `tests/background.test.html` — service worker: замена устаревшей регистрации
  `decvin-proxy` (старый список без `option-search.js`/`auction.js`), пропуск
  актуальной регистрации, снятие/регистрация по разрешению web-proxy, отдельная
  регистрация `bidcars` только при выданном разрешении `bid.cars`, приём
  `pluto.bid.car` в `roe:fetch-image` и динамическое DNR-правило с `Referer`
  для полноразмерных фото (добавляется/снимается по разрешению pluto);
- `tests/bimmerwork.test.html` — поиск опций, светлая тема панели, чистка промо
  и баннеров, компактный вид, галерея фото с аукциона (вставка перед таблицей
  автомобиля, lightbox, удаление записи, переключатели), кнопка лота рядом с
  VIN в строке таблицы, обратимость переключателей;
- `tests/storage-delay-decvin.test.html` и
  `tests/storage-delay-bimmerwork.test.html` — отложенный `chrome.storage`
  (350 мс, после `DOMContentLoaded`/`onReady`): до ответа ничего не скрывается и
  не подключается; после ответа включённые поиск/чистка/компактный вид
  применяются, а выключенный мастер-переключатель не подключает стили/панель
  и не скрывает блоки;
- `tests/options.test.html` и `tests/options-tab.test.html` — вкладки, мастер-
  переключатели, тема, web-proxy, сохранение фото с bid.cars (запрос и отзыв
  bid.cars + pluto.bid.car), отчёт, переход по `?tab=decvin`;
- `tests/popup.test.html` — маршрутизация «Настройки» по активной вкладке
  (`realoem.com`, `dec.vin`, `bimmer.work`, `bid.cars`) и кнопка «Поколения BMW»;
- `tests/run.ps1` также проверяет `python chrome-ext/tools/generate_generations.py --check`,
  чтобы `generations-data.js` совпадал со встроенным набором `tools/bmw_generations/`;
- `tests/build-errors.ps1` — копирует минимальное дерево исходников во временную
  папку и проверяет, что `build.ps1` падает с ожидаемой ошибкой при неверных
  `manifest.json`/`settings.json` и `VERSION` (нет `defaults`, `cssKey`,
  `catalog`, `masterKey`, дубли ключей, несовпадение версии, не-https ссылка
  спойлера, отсутствие исходников);
- `tests/extension-smoke.ps1` — smoke-тест настоящего unpacked-расширения в
  Edge/Chromium: локальный сервер + подмена хостов, проверка обоих миров
  (изолированного и MAIN), `gate`/`ads`/`content`, dec.vin и bimmer.work,
  отсутствие ошибок расширения в консоли;
- `tests/extension-pages-smoke.py` (запускается из smoke-теста по CDP) —
  реальные `options.html`, `popup.html` и `generations.html`:
  - настройки: вкладки и переключатели из `settings.json`, запись в
    `chrome.storage` и сохранение после перезагрузки, кнопка сброса с
    подтверждением и истечением его 3-секундного таймаута, выключенный мастер
    на настоящей странице `showparts` (контент-скрипты и реклама не
    запускаются), включение мастера из popup и синхронизация с настройками;
  - popup: быстрые мастер-переключатели сайтов (блокируются общим мастером,
    записывают `*_master`, синхронизируются с `options.html`), `Esc` вызывает
    `window.close`, кнопка «Поколения BMW» открывает `generations.html` в
    новой вкладке;
  - справочник поколений: загрузка 105 поколений / 443 версии / 173 групп,
    горячая клавиша `/` для фокуса поиска, поиск `G05` с безопасной
    подсветкой только видимых совпадений и снятием меток при очистке, пустое
    состояние и сброс фильтров, фильтр по году и чипу серии `X`,
    метрические/имперские единицы и тёмная/светлая тема с сохранением в
    `chrome.storage`;
- `tests/generations.test.html` — 105 поколений / 443 версии, поиск, год,
  серии, единицы, CSV, печать;
- согласованность `settings.json` ↔ `manifest.json` ↔ `popup.html` ↔
  `options.html` ↔ `content.js`, правила `declarativeNetRequest`, регистрация
  `decvin-proxy`, проверка `pageSupported()`, состав ZIP/распаковки.

DOM-фикстуры и catalog-кейсы запускаются в отдельных профилях Chrome с
ограничением до 6 одновременных браузеров. При ошибке скрипт возвращает
ненулевой код. Те же тесты запускает GitHub
Actions (`.github/workflows/tests.yml`) на `windows-latest` при push и pull
request.

## Отладка

В консоли браузера:

```js
SSAP.options.debug()
```

на `showparts` покажет найденные блоки, коды, названия, группы `and`/`or` и
итоговую строку; `REALOEM_OPTIONS` оставлен как алиас `SSAP.options`.
`SSAP.config` (`SSAP.config.joiner = ' и '`) позволяет менять настройки
форматирования из консоли; цвета подсветки — в `STYLE_CSS`.

Другие отладочные объекты: `window.SSAP_DECVIN` (состояние поиска на dec.vin),
`window.SSAP_BIMMERWORK` (чистка, компактный вид, поиск на bimmer.work),
`window.SSAP_THEME` (тема), `window.SSAP_GENERATIONS` (данные и API справочника
поколений).

## Состав

```
chrome-ext/
  src/common.js          общие хелперы и VERSION контент-скрипта realoem.com
  src/market.js          partxref: группировка по рынкам
  src/showparts.js       showparts: опции, коды, копирование; точка входа
  content.js             сгенерированная склейка модулей + гейт
  manifest.json          манифест MV3
  ads.js                 реклама: слоты, плейсхолдеры, поздние вставки (MAIN)
  src/ad-sizes.js        исходник списка рекламных размеров
  ad-sizes.js            копия для gate.js (изолированный мир)
  ad-sizes-main.js       копия для ads.js (MAIN; отдельное имя — Chromium дедуплицирует одинаковые пути между мирами)
  content-style.js       общий хелпер idempotent <style> (ensure/remove/toggle)
  gate.js                настройки -> CSS, data-roe-* атрибуты, отчёт о рекламе
  decvin.js              dec.vin: поиск по опциям, промо-блоки, web-proxy, галерея фото
  option-search.js       общие логика, панель и стили поиска (dec.vin, bimmer.work)
  auction.js             bid.cars: VIN/фото, chrome.storage.local, общий контроллер галереи
  bidcars.js             bid.cars: кнопка «Сохранить фото в SSAP Helper» (динамический скрипт)
  bimmerwork.js          bimmer.work: поиск, чистка промо, компактный вид
  generations.html/.css/.js   страница справочника поколений BMW
  generations-data.js    сгенерированные данные из tools/bmw_generations
  tools/bmw_generations/ исходные данные справочника поколений BMW
  tools/generate_generations.py  генератор generations-data.js
  tools/runtime-files.ps1  сборщик runtime-файлов для pack.ps1 и тестов
  background.js          service worker: динамические скрипты web-proxy и bid.cars
  settings.json          схема настроек, вкладки и masterKey (источник)
  settings.js            сгенерированная копия для gate/popup/options
  styles.js              сгенерированный CSS для gate.js
  theme.js               светлая/тёмная тема: localStorage + chrome.storage.sync
  popup.*                popup: мастер-переключатель, «Поколения BMW», «Настройки»
  options.*              настройки: вкладки площадок, переключатели
  options-actions.js     действия настроек: отчёт о рекламе, web-proxy, bid.cars
  filters/               realoem.txt, extra.txt (исходники косметических правил)
  filters.css            сгенерированный CSS только для рекламы
  site.css               минималистичный режим realoem.com
  rules/ads.json         статический ruleset declarativeNetRequest
  icons/                 иконка 16/32/48/128 + исходный SVG
  build.ps1, pack.ps1    сборка и упаковка (ZIP/CRX/Store ZIP)
  tests/                 регрессионные тесты
store/                   материалы Chrome Web Store: listing, политика, скриншоты
index.html, site/        сайт расширения для GitHub Pages (site.css, site.js, og.png)
.github/workflows/       CI (tests.yml, release.yml)
dist/                    zip/crx/store zip (не коммитится)
```

Иконка — `chrome-ext/icons/icon.svg` (исходник; PNG 16/32/48/128 лежат рядом
в `chrome-ext/icons/`).

## Репозиторий и релизы

Репозиторий публичный: [`bellioz/ssap-helper`](https://github.com/bellioz/ssap-helper).
Сайт расширения на GitHub Pages: <https://bellioz.github.io/ssap-helper/>
(исходник — `index.html` и `site/`). Релизы публикуются на GitHub Releases
(актуальный — `v6.3.25`): в каждом лежат
ZIP, подписанный CRX и `updates.xml` для self-hosted автообновления. Workflow
`.github/workflows/release.yml` собирает релиз по тегу `vX.Y.Z` и требует
секрет `CRX_KEY_PEM`; workflow `.github/workflows/tests.yml` запускает тесты на
каждый push и pull request.

В `manifest.json` остаётся `update_url` на GitHub Releases для self-hosted
CRX/установок вне Web Store (Linux и управляемые устройства). Для публикации в
Chrome Web Store используйте `chrome-ext/pack.ps1 -Store` — отдельный ZIP без
`update_url`, а также материалы из `store/`. Обычный Chrome на Windows/macOS
обновляет расширения только из Web Store.

## Ограничения

- Контент-скрипты завязаны на текущую разметку сайтов: realoem.com
  (`div.partSearchResults`, `a.opt-code`, `table#partsList`), dec.vin
  (`.eq-row`, `.eq-group`, `.eq-kind`, `#contentBottom`) и bimmer.work (`#epic_report`,
  `/image/options/`, `a[href*="paypal.com/donate"]`, `a[href*="epicvin.com"]`,
  `a[href*="oemnavigations.com"]`, `a[href*="carvertical"]`, строки с
  `<b>код</b><br>English<br>German`). При смене HTML селекторы нужно обновить.
- Правила `declarativeNetRequest` статического ruleset применяются, пока
  расширение включено в браузере; переключатель «Блокировка рекламы» управляет
  косметикой, минимализмом и `ads.js` и может скрывать/восстанавливать слоты на
  лету, но не отключает сетевой ruleset.
- CSS на realoem.com/dec.vin/bimmer.work вставляется тегом `<style>` из кода.
  При строгом `style-src` CSP стили придётся вынести в `content_scripts.css`.
- Данные поколений BMW лежат в `chrome-ext/tools/bmw_generations/`; после
  изменения исходников нужно перегенерировать `generations-data.js`
  (`python chrome-ext/tools/generate_generations.py`, проверка —
  `--check`).
- Работа через web-proxy требует разрешения «читать и изменять данные на всех
  сайтах» (`optional_host_permissions: ["*://*/*"]`); скрипт на чужих
  страницах сразу выходит, если не опознана проксированная страница dec.vin.
  Другие сайты не затрагиваются.
- Фото bid.cars хранятся как ссылки на `mercury.bid.cars` (не файлы). Если
  аукцион удалит лот или CDN изменит защиту, фото перестанут открываться.
  Превью грузятся напрямую с `mercury.bid.cars`; полноразмерные оригиналы
  `pluto.bid.car` вне bid.cars отдают 403 без `Referer`, поэтому их забирает
  `background.js` (DNR-правило с `Referer: https://bid.cars/` + разрешение
  `https://pluto.bid.car/*`). Для сохранения фото нужно один раз включить
  действие на вкладке bid.cars и выдать опциональные разрешения
  `*://*.bid.cars/*` и `https://pluto.bid.car/*`. Если рядом включён web-proxy
  (`*://*/*`), он тоже даёт доступ к bid.cars и pluto, поэтому сначала
  выключите web-proxy. Без разрешения на pluto галерея и просмотр работают на
  превью.
- Версия расширения задаётся вручную в `manifest.json` и поднимается при каждом
  релизе; в Chrome Web Store обновления идут через Store, а для self-hosted CRX —
  через `update_url` и `updates.xml` из GitHub Releases.
