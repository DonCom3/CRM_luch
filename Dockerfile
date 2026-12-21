FROM node:24-alpine
WORKDIR /app
COPY package.json server.js push.js ./
COPY public ./public
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
RUN mkdir -p /data && chown node:node /data
USER node
CMD ["node", "server.js"]
