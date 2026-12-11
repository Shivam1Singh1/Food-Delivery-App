# syntax=docker/dockerfile:1

# The API. Uploaded menu photos live on a volume rather than in the image, so
# a redeploy does not wipe them -- see UPLOAD_DIR below and the compose file.
FROM node:22-alpine

WORKDIR /app

# Dependencies first, so a source-only change does not reinstall them.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Drop root once everything is in place.
RUN mkdir -p /app/uploads && chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=4000
ENV UPLOAD_DIR=/app/uploads

EXPOSE 4000

# The app answers /api/health without needing the database, which is exactly
# what a liveness check should test.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
