# Abhängigkeiten einmal installieren und cachen
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Entwicklung: Vite-Dev-Server mit Hot Reload (Quellcode wird per Volume eingebunden)
FROM deps AS dev
ENV CHOKIDAR_USEPOLLING=1
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev"]

# Alle Prüfungen wie in der CI
FROM deps AS check
COPY . .
CMD ["npm", "run", "check"]

# Produktionsbuild
FROM deps AS build
COPY . .
RUN npm run build

# Vorschau des Produktionsbuilds mit denselben Headern wie auf Cloudflare Pages
FROM node:22-alpine AS preview
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/public/_headers ./public/_headers
COPY --from=build /app/package.json /app/vite.config.ts ./
EXPOSE 4173
CMD ["npm", "run", "preview"]
