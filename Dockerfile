FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Ruffle — програвач Flash; версія та сама, що в static/flash.js
ARG RUFFLE=0.8.0
ADD https://registry.npmjs.org/@ruffle-rs/ruffle/-/ruffle-${RUFFLE}.tgz /tmp/ruffle.tgz
RUN mkdir -p static/ruffle && tar xzf /tmp/ruffle.tgz -C static/ruffle --strip-components=1 --no-same-owner \
    && rm -f /tmp/ruffle.tgz static/ruffle/*.map

# ядро
COPY main.py furry_archiver.py migrate_production.py ./
COPY core/        ./core/
COPY blueprints/  ./blueprints/
COPY static/      ./static/
COPY locales/     ./locales/
COPY migrations/  ./migrations/

# застосунки (furry, дублікати, чат, онлайн, e621, inkbunny)
COPY apps/        ./apps/

# Версія збірки — показується в «Конфігу» (там же перевірка, чи є новіша)
ARG BUILD_NUMBER=dev
ARG BUILD_SHA=
ARG BUILD_IMAGE=
RUN printf '{"build":"%s","sha":"%s","image":"%s","date":"%s"}' \
      "$BUILD_NUMBER" "$BUILD_SHA" "$BUILD_IMAGE" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > /app/VERSION.json

CMD ["python", "-u", "main.py"]
