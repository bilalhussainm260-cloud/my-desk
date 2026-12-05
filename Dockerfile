# My desk — container image
# Small official Node.js image based on Alpine Linux
FROM node:22-alpine

# Run in production mode
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_FILE=/app/data/data.json

WORKDIR /app

# Copy package.json first (better layer caching if dependencies are added later)
COPY package.json ./

# Copy the backend and the website
COPY server.js ./
COPY public ./public

# Folder for saved tasks, links and notes, owned by the non-root "node" user
RUN mkdir -p /app/data && chown -R node:node /app/data

# Don't run as root
USER node

EXPOSE 3000

# Docker marks the container unhealthy if the API stops answering
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/desk > /dev/null || exit 1

# Keep data between runs: mount a volume on /app/data
VOLUME ["/app/data"]

CMD ["node", "server.js"]
