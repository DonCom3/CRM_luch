FROM node:24-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.js push.js ./
COPY public ./public
RUN mkdir -p /data public/vendor \
  && cp node_modules/pdfjs-dist/build/pdf.min.js public/vendor/pdf.min.js \
  && cp node_modules/pdfjs-dist/build/pdf.worker.min.js public/vendor/pdf.worker.min.js \
  && chown -R node:node /data public/vendor
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
USER node
CMD ["node", "server.js"]
