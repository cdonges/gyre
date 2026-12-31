FROM node:22-alpine

ENV NODE_ENV=production HOST=0.0.0.0 PORT=8137 GYRE_DATA=/data
WORKDIR /app

COPY package.json names.json names.original.json ./
COPY shared ./shared
COPY server ./server
COPY public ./public

# Saved games live here. Mount a volume to keep them when the container is replaced.
RUN mkdir /data && chown node:node /data
VOLUME /data

USER node
EXPOSE 8137
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.js"]
