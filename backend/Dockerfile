FROM python:3.13.12-slim-bookworm AS runtime
ARG KOINON_VERSION

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PATH="/opt/venv/bin:$PATH"

# --no-create-home: /app is created by WORKDIR as root, so the application user
# cannot modify its own code.
RUN python -m venv /opt/venv \
    && addgroup --system koinon \
    && adduser --system --ingroup koinon --home /app --no-create-home koinon

WORKDIR /app
LABEL org.opencontainers.image.title="Koinon backend" \
      org.opencontainers.image.version="$KOINON_VERSION" \
      org.opencontainers.image.revision="$KOINON_VERSION"
COPY requirements.txt ./
RUN pip install -r requirements.txt
COPY app ./app
COPY rulebook ./rulebook
COPY wsgi.py ./

# The build context may come from a checkout made under a restrictive umask
# (for example 077) and COPY preserves those modes, which made the code
# unreadable for the unprivileged user. Normalize: root owns the code, nobody
# else can write it, directories are 755, files 644 and executables 755.
RUN chown -R root:root /app \
    && chmod 755 /app \
    && chmod -R u=rwX,go=rX /app/app /app/rulebook /app/wsgi.py /app/requirements.txt \
    && bad="$(find /app \( \( -type d ! -perm 755 \) -o \( -type f ! \( -perm 644 -o -perm 755 \) \) \) -print)" \
    && { test -z "$bad" || { echo "Unexpected permissions in /app:" >&2; echo "$bad" >&2; exit 1; }; }

USER koinon

# Fail the build if the production user cannot read what it must run.
RUN python -c "import os,sys; roots=('/app/app','/app/rulebook'); bad=[os.path.join(d,f) for r in roots for d,_,fs in os.walk(r) for f in fs if not os.access(os.path.join(d,f), os.R_OK)]; bad+=[p for p in ('/app/wsgi.py',) if not os.access(p, os.R_OK)]; print('unreadable:', bad); sys.exit(1 if bad else 0)"

EXPOSE 8000
# --no-control-socket: gunicorn 25.1+ would create gunicorn.ctl in /app (root-owned, and read-only in hardened deployments),
# logging "Control server error: [Errno 30]". Nothing uses the gunicornc admin socket, so it stays off.
CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--workers", "2", "--no-control-socket", "--error-logfile", "-", "wsgi:app"]
