# Realtime gateway (socket.io) — optional companion service for Velurex HMS.
# Runs on any Node host; port is fixed at 3003 (see index.ts).
FROM oven/bun:1-slim
WORKDIR /srv
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile || bun install
COPY index.ts ./
EXPOSE 3003
CMD ["bun", "index.ts"]
