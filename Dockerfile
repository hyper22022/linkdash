# syntax=docker/dockerfile:1
# LinkDash – keine npm-Abhängigkeiten, daher ein einstufiges, schlankes Image.
FROM node:22-alpine

ARG VERSION=1.11.0
LABEL org.opencontainers.image.title="LinkDash" \
      org.opencontainers.image.description="Selbst gehostetes Link-Dashboard mit Lesezeichen, Archiv und TOTP-2FA" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="MIT"

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3210 \
    DATA_DIR=/data

WORKDIR /app
# Anwendungsdateien gehören root und sind für den Laufzeitbenutzer nur lesbar
COPY package.json server.js ./
COPY lib ./lib
COPY routes ./routes
COPY public ./public
COPY extension ./extension
COPY tools ./tools

RUN mkdir -p /data && chown node:node /data && chmod 700 /data

USER node
VOLUME ["/data"]
EXPOSE 3210

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1

CMD ["node", "server.js"]
