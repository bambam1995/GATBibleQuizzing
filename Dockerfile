FROM node:20-slim

# Build tools required for native better-sqlite3 on Linux
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install backend dependencies
COPY package*.json ./
RUN npm install

# Install frontend dependencies & build production bundle
COPY client/package*.json ./client/
RUN npm --prefix client install --include=dev
COPY client ./client
RUN npm run build

# Copy server source
COPY server.js ./
COPY server ./server
COPY .env.example ./

# Remove dev dependencies and client node_modules to keep image slim
RUN npm prune --omit=dev && rm -rf client/node_modules

ENV NODE_ENV=production
ENV PORT=3500
ENV DATA_DIR=/data

RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 3500
CMD ["node", "server.js"]
