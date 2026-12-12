FROM node:22.22.0-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22.22.0-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    KOINON_STANDALONE=true
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_ENABLED=false
ARG NEXT_PUBLIC_FIREBASE_API_KEY=
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID=
ARG NEXT_PUBLIC_FIREBASE_APP_ID=
ARG NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS=
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN test -n "$NEXT_PUBLIC_SUPABASE_URL" \
    && test -n "$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
    && chown -R node:node /app
USER node
RUN npm run build
# COPY . . keeps whatever modes a restrictive-umask checkout produced (600/700).
# Normalize what the runtime stage copies so other users can read and traverse
# it, while only the owner can write.
RUN chmod -R u=rwX,go=rX .next/standalone .next/static public

FROM node:22.22.0-bookworm-slim AS runtime
ARG KOINON_VERSION
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
LABEL org.opencontainers.image.title="Koinon frontend" \
      org.opencontainers.image.version="$KOINON_VERSION" \
      org.opencontainers.image.revision="$KOINON_VERSION"
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
# O volume nomeado do cache de imagens do Next monta em /app/.next/cache. Um volume novo herda dono e modo desta pasta; sem ela o Docker a cria
# como root e o usuário node leva EACCES ao otimizar imagens. Pasta própria do node, modo 0755, execução sem root.
RUN install -d -o node -g node -m 0755 /app/.next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status < 500 ? 0 : 1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
