# RealOEM userscripts

Два пользовательских скрипта для [realoem.com](https://www.realoem.com) — каталога
оригинальных запчастей BMW. Убирают неудобства при работе с таблицами каталога:
страницы `showparts` (опции автомобиля) и `partxref` (применимость детали).

Скрипты не обращаются к сети, ничего не отправляют и не собирают — вся работа
идёт в браузере, поверх уже загруженной страницы.

## Установка

Нужен менеджер userscript'ов: [Tampermonkey](https://www.tampermonkey.net/) или
[Violentmonkey](https://violentmonkey.github.io/). Дальше — кнопка нужного скрипта:
менеджер сам откроет страницу установки.

| Скрипт | Версия | Страницы | Установка |
| --- | --- | --- | --- |
| **RealOEM Market Group**<br>`realoem-market-group.user.js` | 5.3 | `partxref` | [![Установить в Tampermonkey](https://img.shields.io/badge/Установить-Tampermonkey-4caf50?style=flat-square&logo=tampermonkey&logoColor=white)](https://raw.githubusercontent.com/bellioz/realoem/main/realoem-market-group.user.js) |
| **RealOEM Delink Option Codes**<br>`realoem-delink-options.user.js` | 1.0 | `showparts` | [![Установить в Tampermonkey](https://img.shields.io/badge/Установить-Tampermonkey-4caf50?style=flat-square&logo=tampermonkey&logoColor=white)](https://raw.githubusercontent.com/bellioz/realoem/main/realoem-delink-options.user.js) |

Обе кнопки можно нажать подряд — скрипты работают на разных страницах и не
конфликтуют.

<details>
<summary>Установка вручную / обновление</summary>

1. Открыть `.user.js` в репозитории и нажать **Raw** — менеджер предложит установку.
2. Обновление — тем же способом либо через «Проверить обновления» в менеджере
   (скрипты помечены `@version`, так что Tampermonkey увидит новую версию).
3. Если кнопка открывает текст вместо установки — менеджер userscript'ов не
   перехватил ссылку: создайте новый скрипт вручную и вставьте содержимое файла.

</details>

## realoem-market-group.user.js

**RealOEM Market Group** · v5.3 · страница `https://www.realoem.com/bmw/*/partxref*`
· требуется `GM_addStyle`.

На странице применимости детали все записи идут одним плоским списком, и
приходится глазами выискивать, какие версии — американские, а какие — для
остальных рынков.

Скрипт разбирает список и строит вместо него две таблицы:

- **US Models** — записи рынка `USA`, с меткой серии и пометкой `LCI` / `Pre-LCI`;
- **Other Markets** — все остальные рынки, по умолчанию свёрнута.

В таблицах есть колонки *Trim, Body, Engine, Trans, Market, Link* (колонка
*Trans* показывается только если данные о коробке вообще присутствуют),
сортировка по клику на заголовок, подсветка американских строк и кликабельные
ссылки на детали. Заголовки таблиц сворачиваются/разворачиваются.

Кнопки над таблицами:

- **show original** — вернуться к исходному виду страницы (и обратно);
- **copy table** — скопировать верхнюю таблицу в буфер обмена как TSV, чтобы
  вставить в Excel/Google Sheets.

Скрипт ждёт появления результатов через `MutationObserver`, поэтому работает и
при подгрузке таблицы после открытия страницы, и не срабатывает в детальном
просмотре, где у списка другая структура.

## realoem-delink-options.user.js

**RealOEM Delink Option Codes** · v1.0 · страница
`https://www.realoem.com/bmw/*/showparts*`.

На странице комплектации коды опций (`S202A`, `S206A`, …) оформлены ссылками,
и случайный клик уводит со страницы — при копировании текста ссылки ещё и
превращаются в мусор.

Скрипт заменяет ссылки вида `a.opt-code` и `a[href*="/options?code="]` обычным
текстом, сохраняя сам код. Хвосты `=No` / `=Yes` лежат в соседнем текстовом узле
и не затрагиваются. Через `MutationObserver` то же самое применяется к таблице,
если она дорисовывается после загрузки.

## Состав

```
realoem-market-group.user.js     группировка записей partxref по рынкам (v5.3)
realoem-delink-options.user.js   отключение ссылок на коды опций (v1.0)
```

## Ограничения

Оба скрипта завязаны на текущую разметку realoem.com (`div.partSearchResults`,
`a.opt-code` и т. п.). Если сайт поменяет HTML, селекторы придётся обновить.
