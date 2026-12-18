# One container serves the API, the website and the back office.
FROM node:22-alpine AS web
WORKDIR /app
COPY shared ./shared
COPY web/package*.json ./web/
RUN npm --prefix web ci
COPY web ./web
RUN npm --prefix web run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev
COPY server ./server
COPY --from=web /app/web/dist ./web/dist
EXPOSE 3000
CMD ["npm", "--prefix", "server", "start"]
