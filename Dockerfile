FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM dependencies AS build
COPY . .
RUN npm run build

FROM build AS demo-seed
RUN node scripts/demo.mjs --export /tmp/postcard-demo.sqlite

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    SPLITTRIP_DB_PATH=/data/splittrip.sqlite \
    SPLITTRIP_SNAPSHOT_DIR=/data/snapshots
WORKDIR /app
RUN mkdir -p /data && chown -R node:node /data
COPY --from=build --chown=node:node /app/dist/standalone/ ./
COPY scripts/docker-start.mjs ./docker-start.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "docker-start.mjs"]

FROM runtime AS demo
COPY --from=demo-seed --chown=node:node /tmp/postcard-demo.sqlite /data/splittrip.sqlite

FROM runtime AS production
