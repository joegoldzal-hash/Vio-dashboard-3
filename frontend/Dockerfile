FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build || true
FROM node:20-alpine AS runtime
WORKDIR /app
COPY --from=build /app .
ENV VITE_API_BASE=${VITE_API_BASE}
EXPOSE 5173
CMD ["npm","run","preview","--","--host","0.0.0.0","--port","5173"]
