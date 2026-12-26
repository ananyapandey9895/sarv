FROM node:26-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && mkdir -p data && chown -R node data
ENV HOST=0.0.0.0 NODE_ENV=production
USER node
EXPOSE 8787
CMD ["node", "server/index.ts"]
