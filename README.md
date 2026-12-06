<div align="center">

# 🗄 Archive

**Власний архів зображень і відео на своєму сервері.**
Каталог, теги, автори, пошук джерел, дублікати, доступ для друзів і чат між архівами — в одному Docker-контейнері.

[![Docker](https://github.com/Happy-Felix-Pika/Archive_New/actions/workflows/docker.yml/badge.svg)](https://github.com/Happy-Felix-Pika/Archive_New/actions/workflows/docker.yml)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-backend-000?logo=flask)
![MariaDB](https://img.shields.io/badge/MariaDB%20%2F%20MySQL-database-003545?logo=mariadb&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?logo=docker&logoColor=white)
![UI](https://img.shields.io/badge/UI-🇺🇦%20Українська%20%7C%20🇬🇧%20English-555)

[Можливості](#-можливості) · [Встановлення](#-встановлення) · [Оновлення](#-оновлення) · [Для розробників](#-для-розробників) · [English](#-english)

</div>

---

## Що це

Archive — це домашня «бібліотека» для колекції артів, ілюстрацій і відео. Файли лежать у звичайних
теках на твоєму диску, а архів додає до них зручний перегляд, теги, автоматичне завантаження нових
робіт улюблених авторів, пошук оригіналів і спільний доступ для друзів.

Жодних хмар і підписок: усе працює на твоєму сервері, NAS чи домашньому ПК.

## ✨ Можливості

<table>
<tr>
<td width="50%" valign="top">

### 📁 Каталог
- Звичайні теки з диска — нічого не перепаковується
- Пошук, сортування, мініатюри, перегляд відео
- ★ Обрані файли й **обрані теки** для кожного користувача
- Завантаження з ПК, кошик з відновленням
- Кнопка «нагору» й швидкий перехід у корінь

</td>
<td width="50%" valign="top">

### 🖼 Арти
- Стрічка й сітка з усіх тек разом
- Фільтр тегами: клік — включити, ще клік — виключити
- Приховування окремих авторів
- Серії / пули
- «🔗 Поділитися» — публічне посилання на роботу або цілу серію

</td>
</tr>
<tr>
<td valign="top">

### 🎨 Автори й автооновлення
- Тека на кожного автора, його інші ніки
- Автоматичне завантаження нових робіт
- Теги підтягуються разом із роботами
- Підтримувані джерела: e621, Inkbunny, Telegram-канали

</td>
<td valign="top">

### 🌐 Онлайн
- Перегляд підключених джерел прямо з архіву
- Пошук тегами, сторінки «N з M»
- Завантаження однієї роботи або всього автора одним кліком

</td>
</tr>
<tr>
<td valign="top">

### 🔎 Пошук джерел
- Знаходить оригінал для «безіменних» файлів за самою картинкою
- MD5 → FuzzySearch → IQDB → Fluffle (працює без ключів)
- Упевнені збіги одразу переносять автора й теги
- Решта — на перевірку, з прогресом у шапці

</td>
<td valign="top">

### 🧹 Дублікати
- Перцептивні хеші для картинок і відео
- Порівняння пар і пакетне розбирання
- Видалене спершу йде в журнал і кошик — можна відкотити

</td>
</tr>
<tr>
<td valign="top">

### 👥 Користувачі й доступ
- Реєстрація за кодами допуску, ролі: адмін, модератор, користувач
- **Правила доступу**: «показати / сховати теки, якщо…» з умовами І / АБО / НЕ
- Групи людей, ручні винятки на окремій теці
- «Очима користувача» — видно, хто що бачить і чому

</td>
<td valign="top">

### 🤝 Архіви друзів
- Підключення чужого архіву за ключем доступу
- Перегляд, обране й мініатюри чужої колекції
- Чат між архівами: файли, нотатки, сповіщення, позначка «прочитано»
- Власник ключа сам вирішує, які теки видно

</td>
</tr>
</table>

**А ще:** журнал модератора з прев'ю й відкатом · фонові задачі з прогресом · сповіщення про нову
версію в «Конфігу» · інтерфейс українською та англійською · застосунки-модулі, які можна вмикати й
вимикати.

## 🚀 Встановлення

Потрібен лише **Docker** (з Compose). Образ збирається автоматично для `amd64` і `arm64`, тож
підходить і для звичайного сервера, і для Raspberry Pi / ARM-NAS.

### 1. Створи `docker-compose.yml`

```yaml
services:
  archive:
    image: happypika/furry-archiver:latest
    container_name: archive
    restart: unless-stopped
    ports:
      - "5000:5000"
    volumes:
      - ./data:/data                    # налаштування, ключі, службові файли
      - /шлях/до/твоєї/колекції:/data/library   # самі файли архіву
    depends_on:
      - db

  db:
    image: mariadb:11
    container_name: archive-db
    restart: unless-stopped
    environment:
      MARIADB_DATABASE: archive
      MARIADB_USER: archive
      MARIADB_PASSWORD: заміни-на-свій-пароль
      MARIADB_ROOT_PASSWORD: заміни-на-інший-пароль
    volumes:
      - ./mysql:/var/lib/mysql
```

> Заміни `/шлях/до/твоєї/колекції` на теку з файлами і обидва паролі — на свої.

### 2. Запусти

```bash
docker compose up -d
```

### 3. Налаштуй у браузері

Відкрий **http://адреса-сервера:5000**, і майстер проведе далі:

1. **База даних:** хост `db`, порт `3306`, користувач `archive`, пароль з `docker-compose.yml`, база `archive`.
2. **Перший акаунт.** Хто реєструється першим, стає адміністратором (код допуску не потрібен).
3. **Сховище:** шлях `/data/library`, тобто тека, яку ти змонтував у контейнер.

Готово. Інших людей запрошуй через **🔑 Коди допуску**, а що їм видно — налаштовуй у
**Каталог → 🛡 Правила доступу**. За замовчуванням новий користувач не бачить жодної теки, доки ти
не відкриєш йому доступ.

### Ключі джерел (необов'язково)

Для автозавантаження й «Онлайн» додай свої акаунти e621 / Inkbunny у **⚙ Конфіг**. Пошук джерел
через Fluffle працює без жодних ключів.

## 🔄 Оновлення

```bash
docker compose pull
docker compose up -d
```

Нові таблиці й міграції застосовуються автоматично під час запуску. Номер збірки й наявність нової
версії видно в **⚙ Конфіг**.

> Переводиш старий архів (до модульної версії) зі справжніми даними? Дивись
> [MIGRATION.md](MIGRATION.md).

## 🛠 Для розробників

```
core/            ядро: база, авторизація, кеші, задачі, правила доступу
blueprints/      API ядра: каталог, галерея, теги, користувачі, федерація…
apps/installed/  застосунки: автори, онлайн, джерела, дублікати, чат, пошук джерел, Telegram
static/          інтерфейс (vanilla JS + CSS, без збірки)
locales/         переклади
migrations/      SQL-міграції
```

Запуск без Docker:

```bash
pip install -r requirements.txt
CONFIG_DIR=./config python main.py      # http://localhost:5000
```

Свій застосунок (нова вкладка, налаштування, фонові задачі) пишеться за
[APP_DEVELOPMENT_GUIDE.md](APP_DEVELOPMENT_GUIDE.md).

Кожен push у `main` збирає й публікує Docker-образ через GitHub Actions.

---

## 🇬🇧 English

**Archive** is a self-hosted library for your collection of artwork, illustrations and videos. Files stay
in plain folders on your disk; Archive adds browsing, tags, automatic downloads of new works from
followed artists, reverse source search, duplicate detection, fine-grained access rules for other users,
and connecting friends' archives with built-in chat. Everything runs on your own hardware in one Docker
container.

**Quick start:** use the `docker-compose.yml` above, run `docker compose up -d`, open
`http://your-server:5000`, connect the database (host `db`), register the first account (it becomes the
admin) and set storage to `/data/library`. The UI is available in Ukrainian and English.

**Update:** `docker compose pull && docker compose up -d`. Migrations run automatically on start.

<div align="center">
<sub>Зроблено для себе й друзів · Made for ourselves and friends</sub>
</div>
