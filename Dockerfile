# Campusly: one container serves the API and the built React app.
FROM node:20-alpine AS build
WORKDIR /app
COPY client/package*.json client/
RUN cd client && (npm ci --ignore-scripts || npm install --ignore-scripts)
COPY client client
RUN cd client && npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY server/package*.json server/
RUN cd server && (npm ci --omit=dev --ignore-scripts || npm install --omit=dev --ignore-scripts)
COPY server server
COPY --from=build /app/client/dist client/dist
RUN mkdir -p server/uploads
EXPOSE 5000
CMD ["node", "server/src/index.js"]
