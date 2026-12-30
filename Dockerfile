FROM node:26-slim
# ca-certificates: the slim image ships none, and LiveKit's native rtc-node needs
# system root CAs to open its wss:// TLS connection (otherwise: "no native root CA
# certificates found").
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && mkdir -p data && chown -R node data
ENV HOST=0.0.0.0 NODE_ENV=production
USER node
EXPOSE 8787
CMD ["node", "server/index.ts"]
