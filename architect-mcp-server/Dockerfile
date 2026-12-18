# The MCP gateway is intended to run on the user's device beside llama.cpp.
# This image packages the HTTP/MCP gateway only; it does not bundle model weights.
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
ENV PORT=3001
ENV HOST=127.0.0.1
ENV LOCAL_LLM_BASE_URL=http://127.0.0.1:9931
ENV ARCHITECT_MODEL=qwen3.5-4b-local
EXPOSE 3001
CMD ["node", "dist/index.js"]
