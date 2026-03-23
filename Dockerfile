# === Build Stage ===
FROM node:20-alpine AS builder
WORKDIR /app

# Install only engine workspace dependencies.
COPY package.json package-lock.json ./
COPY engine/package.json ./engine/package.json
RUN npm install --workspace engine

# Copy only files needed by the backend runtime/build.
COPY engine ./engine
COPY lens-packs ./lens-packs
COPY governance ./governance

# Build backend workspace.
RUN npm run build -w engine

# === Runtime Stage ===
FROM node:20-alpine
WORKDIR /app

# Runtime uses the built backend workspace and its dependencies.
COPY package.json ./package.json
COPY engine/package.json ./engine/package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/engine ./engine
COPY --from=builder /app/lens-packs ./lens-packs
COPY --from=builder /app/governance ./governance

EXPOSE 8080
ENV PORT=8080

CMD ["npm", "start", "-w", "engine"]
