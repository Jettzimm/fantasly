FROM node:22-slim
WORKDIR /app
COPY package.json server.js ./
COPY core core
COPY host host
COPY public public
COPY extension extension
ENV NODE_ENV=production PORT=3000 DB_FILE=/data/fantasly.db
VOLUME /data
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
