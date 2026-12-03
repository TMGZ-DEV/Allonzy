# Image de l'API pour le serveur de développement.
# Contexte de construction : la racine du dépôt (espaces de travail npm).
#   docker build -f apps/api/Dockerfile -t allonzy-api .
FROM node:22-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false

# OpenSSL : Prisma le détecte pour choisir ses moteurs.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

# Dépendances seules d'abord (cache Docker) : manifestes, lockfile, et de quoi lancer `prisma generate`.
COPY package.json package-lock.json .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
# shortcut: devDependencies installées (tsx exécute le TypeScript, le CLI prisma applique les migrations) ;
# une compilation dédiée viendra avec l'hébergement de production.
RUN npm ci --workspace @allonzy/api --include=dev --no-audit --no-fund && npm cache clean --force

COPY packages/shared packages/shared
COPY apps/api apps/api

USER node
WORKDIR /app/apps/api
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

# Migrations appliquées à chaque démarrage, puis l'API (exec : elle reçoit SIGTERM).
CMD ["sh", "-c", "npx prisma migrate deploy && exec npx tsx src/index.ts"]
