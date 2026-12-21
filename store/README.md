# Материалы для Chrome Web Store

Здесь лежат готовые тексты и политика конфиденциальности для карточки
расширения. Скриншоты — в `store/screenshots/`.

## 1. Сборка для загрузки

```powershell
powershell -ExecutionPolicy Bypass -File chrome-ext\pack.ps1 -Store
```

Готовый файл: `dist\SSAP-Helper-<версия>-store.zip`.

В нём:
- только runtime-файлы расширения (без `tests/`, `tools/`, `src/`, README);
- из `manifest.json` удалён `update_url` — обновлениями управляет Chrome Web Store;
- проверено, что `description` в манифесте не длиннее 132 символов.

Загружать в Store нужно именно **ZIP**, не CRX.

## 2. Публикация

1. Откройте https://chrome.google.com/webstore/devconsole и зарегистрируйте
   аккаунт разработчика (разовый взнос $5).
2. **New item** → загрузите `SSAP-Helper-<версия>-store.zip`.
3. Заполните **Store listing** по `store/listing.md`.
   - иконка 128×128: `chrome-ext/icons/icon-128.png`;
   - скриншоты 1280×800 из `store/screenshots/` (минимум один).
4. Заполните **Privacy practices** по `store/listing.md`:
   - данные не собираются;
   - удалённый код не используется;
   - обоснования разрешений уже сформулированы.
5. Укажите Privacy policy URL — опубликуйте `store/privacy-policy.html`
   (например, через GitHub Pages; при публикации из корня `main` ссылка будет
   `https://bellioz.github.io/ssap-helper/store/privacy-policy.html`) и вставьте
   ссылку в карточку.
6. **Distribution**: Public, бесплатно, нужные регионы.
7. **Submit for review**, после одобрения — **Publish**.

## 3. Что важно помнить

- Chrome Web Store выдаст расширению собственный ID. Он не совпадёт с ID
  локальной CRX-сборки, поэтому настройки пользователей self-hosted CRX не
  перенесутся.
- Последующие обновления публикуются через Developer Dashboard с новой
  версией в `manifest.json`; `update_url` для Store не нужен.
- Для каждого обновления собирайте новый `-Store` ZIP и загружайте его в
  карточку расширения.
