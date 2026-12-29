FROM node:24-bookworm-slim AS build
WORKDIR /work
RUN chown node:node /work
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node . .
RUN --network=none npm run check && npm run build && npm run test:domain && npm test && node --test server/release.test.mjs

FROM node:24-bookworm-slim
ENV NODE_ENV=production NODE_NO_WARNINGS=1 ST_DATA=/data ST_BACKUPS=/backups ST_IMPORT=/transfer BIND_ADDRESS=0.0.0.0
WORKDIR /app
RUN mkdir -p /data /transfer /backups && touch /data/.init && chown -R node:node /data /backups
COPY --from=build --chown=node:node /work/server/ ./server/
COPY --from=build --chown=node:node /work/web/ ./web/
COPY --from=build --chown=node:node /work/licenses/ ./licenses/
ARG ST_DOMAIN=shifts.example.com
ARG ST_REVISION=local
ENV ST_DOMAIN=$ST_DOMAIN ST_REVISION=$ST_REVISION
LABEL com.smalltalk.shifts.tree=$ST_REVISION
USER node
CMD ["node", "server/app.mjs"]
