FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
RUN npm ci --ignore-scripts --legacy-peer-deps --no-audit --no-fund
COPY . .
RUN npm run build:web
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist-web ./dist-web
COPY server ./server
USER node
EXPOSE 8080
CMD ["node", "server/web.mjs"]
