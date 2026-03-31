# PokerCat

Multiplayer Texas Hold'em Poker im Browser. Echtzeit-Kommunikation via Pusher, Backend via tRPC + Prisma auf CockroachDB, Auth via Discord/Google/GitHub OAuth.

## Tech Stack

| Bereich | Technologie |
|---|---|
| Framework | Next.js 13 (T3 Stack) |
| Sprache | TypeScript |
| API | tRPC |
| Auth | NextAuth.js |
| Datenbank | CockroachDB + Prisma ORM |
| Realtime | Pusher |
| Styling | Tailwind CSS + NextUI |

---

## Voraussetzungen

- **Node.js** ≥ 18
- **pnpm** — `npm install -g pnpm`
- Ein **CockroachDB**-Cluster (kostenlos unter https://cockroachlabs.cloud)
- Ein **Pusher**-Account (kostenloser Sandbox-Plan reicht, https://pusher.com)
- Mindestens **einen OAuth-Provider** (Discord, Google oder GitHub)

---

## Lokale Entwicklung

### 1. Abhängigkeiten installieren

```bash
pnpm install
```

### 2. Umgebungsvariablen setzen

```bash
cp .env.example .env
```

`.env` befüllen — siehe [Umgebungsvariablen](#umgebungsvariablen) weiter unten.

### 3. Datenbank einrichten

```bash
pnpm dlx prisma db push
```

### 4. Entwicklungsserver starten

```bash
pnpm dev
```

App läuft unter http://localhost:3000.

> **Hinweis:** Pusher-Webhooks (für automatisches Disconnect-Handling) funktionieren lokal nicht ohne einen Tunnel (z.B. [ngrok](https://ngrok.com)). Das Spiel selbst läuft trotzdem vollständig.

---

## VPS-Deployment (Self-Hosting)

Diese Anleitung setzt einen Linux-VPS mit einer Domain voraus (z.B. `poker.example.com`).

### 1. VPS vorbereiten

```bash
# Node.js 18+ installieren (via nvm empfohlen)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
source ~/.bashrc
nvm install 18
nvm use 18

# pnpm installieren
npm install -g pnpm

# PM2 installieren (Prozess-Manager)
npm install -g pm2

# Nginx installieren
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
```

### 2. App auf den VPS deployen

```bash
# Repo klonen
git clone <dein-repo-url> /var/www/pokercat
cd /var/www/pokercat

# Abhängigkeiten installieren
pnpm install

# .env erstellen und befüllen
cp .env.example .env
nano .env
```

Wichtig in der `.env` für Production:
```env
NEXTAUTH_URL=https://poker.example.com
NODE_ENV=production
```

### 3. Datenbank-Schema pushen

```bash
pnpm dlx prisma db push
```

### 4. App bauen und starten

```bash
pnpm build
pm2 start "pnpm start" --name pokercat
pm2 save
pm2 startup   # Autostart nach Reboot einrichten (Befehl ausführen der ausgegeben wird)
```

### 5. Nginx konfigurieren

```bash
sudo nano /etc/nginx/sites-available/pokercat
```

Inhalt:
```nginx
server {
    listen 80;
    server_name poker.example.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/pokercat /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 6. SSL einrichten (HTTPS)

```bash
sudo certbot --nginx -d poker.example.com
```

Certbot aktualisiert die Nginx-Config automatisch. SSL erneuert sich selbst.

### 7. Pusher-Webhook konfigurieren

Im Pusher-Dashboard unter **Webhooks**:

- **URL:** `https://poker.example.com/api/pusher_poker_existence`
- **Event types:** Channel existence

Das ist alles — kein Proxy, kein Rust Socket-Server nötig.

### 8. Updates deployen

```bash
cd /var/www/pokercat
git pull
pnpm install
pnpm build
pm2 restart pokercat
```

---

## Umgebungsvariablen

### Datenbank

| Variable | Beschreibung |
|---|---|
| `DATABASE_URL` | CockroachDB Connection String |

Format: `postgresql://user:password@host:26257/pokercat?sslmode=verify-full`

**CockroachDB einrichten:**
1. Kostenlosen Cluster anlegen auf https://cockroachlabs.cloud
2. Unter *Connect* → *Connection string* → Format: PostgreSQL

---

### NextAuth

| Variable | Beschreibung |
|---|---|
| `NEXTAUTH_SECRET` | Zufälliger String — `openssl rand -base64 32` |
| `NEXTAUTH_URL` | Basis-URL der App (`http://localhost:3000` lokal, `https://deine-domain.com` in Prod) |

---

### OAuth-Provider

Mindestens einen konfigurieren. Leere Strings für nicht genutzte Provider sind ok.

**Discord** (einfachste Einrichtung)
1. App anlegen: https://discord.com/developers/applications
2. Unter *OAuth2 → Redirects*: `https://deine-domain.com/api/auth/callback/discord`

| Variable | Wert |
|---|---|
| `DISCORD_CLIENT_ID` | Client ID |
| `DISCORD_CLIENT_SECRET` | Client Secret |

**Google**
1. Projekt in Google Cloud: https://console.cloud.google.com → APIs & Services → Credentials
2. OAuth 2.0 Client erstellen, Redirect: `https://deine-domain.com/api/auth/callback/google`

| Variable | Wert |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID |
| `GOOGLE_CLIENT_SECRET` | Client Secret |

**GitHub**
1. OAuth App: https://github.com/settings/developers
2. Authorization callback URL: `https://deine-domain.com/api/auth/callback/github`

| Variable | Wert |
|---|---|
| `GITHUB_CLIENT_ID` | Client ID |
| `GITHUB_CLIENT_SECRET` | Client Secret |

---

### Pusher

1. App anlegen auf https://pusher.com
2. *App Settings* → **Enable client events** aktivieren
3. *Webhooks* → URL eintragen: `https://deine-domain.com/api/pusher_poker_existence`, Event: Channel existence

| Variable | Wo zu finden |
|---|---|
| `NEXT_PUBLIC_PUSHER_APP_ID` | Pusher Dashboard → App Keys |
| `NEXT_PUBLIC_PUSHER_APP_KEY` | Pusher Dashboard → App Keys |
| `NEXT_PUBLIC_PUSHER_CLUSTER` | Pusher Dashboard → App Keys (z.B. `eu`) |
| `PUSHER_SECRET` | Pusher Dashboard → App Keys |

---

## Scripts

| Script | Beschreibung |
|---|---|
| `pnpm dev` | Entwicklungsserver |
| `pnpm build` | Produktions-Build |
| `pnpm start` | Produktions-Server |
| `pnpm studio` | Prisma Studio (DB-Browser) |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier |

---

## Projektstruktur

```
src/
├── code/               # Reine Spiellogik (unabhängig von DB und UI)
│   ├── cards.ts            # Kartendecks und Hand-Evaluierung
│   ├── classes/            # MPGameState, MPLobby, MPPlayer, MPUser
│   └── game_data.ts        # Zod-Schemas für Spielzustand
├── components/         # React-Komponenten
│   ├── table_old.tsx       # Spieltisch-UI
│   ├── timer.tsx           # Countdown-Timer
│   └── layout.tsx          # Navigation und Layout
├── pages/              # Next.js-Seiten und API-Routes
│   ├── index.tsx           # Startseite
│   ├── lobby/[id]/         # Lobby- und Spielseite
│   ├── social.tsx          # Freundesliste
│   ├── settings.tsx        # Einstellungen
│   └── api/                # REST-Endpoints (Pusher-Webhooks, Timer)
└── server/             # Backend
    ├── api/routers/        # tRPC-Router (game, lobby, user)
    ├── auth.ts             # NextAuth-Konfiguration
    └── db.ts               # Prisma-Client
```

---

## Spielablauf

1. Einloggen via Discord, Google oder GitHub
2. **Join** — tritt einer öffentlichen Lobby bei; startet automatisch mit Countdown sobald ≥ 2 Spieler da sind
3. **Create** — erstellt eine private Lobby; Owner kann manuell starten sobald ≥ 2 Spieler beigetreten sind
4. Texas Hold'em — Setzen, Checken, Folden, All-In
5. Nach Spielende startet automatisch eine neue Runde, Blinds rotieren
