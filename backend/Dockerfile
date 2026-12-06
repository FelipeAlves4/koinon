FROM python:3.13.12-slim-bookworm AS runtime
ARG KOINON_VERSION

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PATH="/opt/venv/bin:$PATH"

RUN python -m venv /opt/venv \
    && addgroup --system koinon \
    && adduser --system --ingroup koinon --home /app koinon

WORKDIR /app
LABEL org.opencontainers.image.title="Koinon backend" \
      org.opencontainers.image.version="$KOINON_VERSION" \
      org.opencontainers.image.revision="$KOINON_VERSION"
COPY requirements.txt ./
RUN pip install -r requirements.txt
COPY app ./app
COPY rulebook ./rulebook
COPY wsgi.py ./
USER koinon
EXPOSE 8000
CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--workers", "2", "--error-logfile", "-", "wsgi:app"]
