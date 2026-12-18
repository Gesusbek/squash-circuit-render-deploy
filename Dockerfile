FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/app/data/tournament.sqlite
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.mjs store.mjs platform.mjs privacy.mjs network.mjs backup.mjs render-seed.mjs render-start.mjs render-keepalive.mjs cloud-start.mjs cloud-store.mjs cloud-snapshot.mjs ./
COPY public ./public
COPY certs ./certs
RUN mkdir -p /app/data && chown node:node /app/data
EXPOSE 3000
VOLUME ["/app/data"]
CMD ["node", "render-start.mjs"]
