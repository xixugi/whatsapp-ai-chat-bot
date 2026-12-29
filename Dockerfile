FROM oven/bun:1.4-slim AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.4-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules/baileys-core/dist/wasm ./dist/wasm
COPY --from=build /app/migrations ./migrations
RUN mkdir -p data/whatsapp-auth && chown -R bun:bun /app
USER bun
EXPOSE 3100
CMD ["bun", "dist/index.js"]
