FROM node:22-bookworm-slim AS build

WORKDIR /app/apps/api

COPY apps/api/package*.json ./
RUN npm ci

COPY apps/api/tsconfig.json ./
COPY apps/api/src ./src

RUN npm run build

FROM node:22-bookworm-slim AS production

ENV NODE_ENV=production

WORKDIR /app/apps/api

COPY apps/api/package*.json ./
RUN npm ci --omit=dev

COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/scripts-migrate.mjs ./scripts-migrate.mjs
COPY db/migrations /app/db/migrations

EXPOSE 5000

CMD ["sh", "-c", "node scripts-migrate.mjs && npm start"]
