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
| Socket-Server | Rust (Tokio) |

---

## Voraussetzungen

- **Node.js** ≥ 18
- **pnpm** (`npm install -g pnpm`)
- **Rust + Cargo** (für den Socket-Server, optional für lokale Entwicklung)
  - Installation: https://rustup.rs
- Ein **CockroachDB**-Cluster (kostenlos unter https://cockroachlabs.cloud)
- Ein **Pusher**-Account (kostenloser Sandbox-Plan reicht aus, https://pusher.com)
- Mindestens **einen OAuth-Provider** (Discord, Google oder GitHub)

---

## Setup

### 1. Dependencies installieren

```bash
pnpm install
```

### 2. Umgebungsvariablen konfigurieren

```bash
cp .env.example .env
```

Dann `.env` mit den eigenen Werten befüllen (siehe Abschnitt [Umgebungsvariablen](#umgebungsvariablen)).

### 3. Datenbank einrichten

Schema in die Datenbank pushen:

```bash
pnpm dlx prisma db push
```

Prisma Client generieren (wird auch automatisch nach `pnpm install` ausgeführt):

```bash
pnpm dlx prisma generate
```

### 4. Entwicklungsserver starten

```bash
pnpm dev
```

Die App läuft unter http://localhost:3000.

### 5. Socket-Server starten (optional, für Disconnect-Handling)

Der Rust-Socket-Server leitet eingehende Webhook-Anfragen vom Proxy an die lokale Next.js-App weiter. Ohne ihn funktioniert das Spiel, aber Spieler werden bei Verbindungsabbruch nicht automatisch aus der Lobby entfernt.

```bash
pnpm socket
```

> Der Socket-Server liest `PROXY_URL` und `PROXY_SECRET` aus der `.env`.

---

## Umgebungsvariablen

### Datenbank

| Variable | Beschreibung |
|---|---|
| `DATABASE_URL` | CockroachDB Connection String (Format: `postgresql://user:pass@host:26257/db?sslmode=verify-full`) |

**CockroachDB einrichten:**
1. Account erstellen auf https://cockroachlabs.cloud
2. Neuen kostenlosen Cluster anlegen
3. Unter *Connect* den Connection String kopieren (PostgreSQL-Format)

### NextAuth

| Variable | Beschreibung |
|---|---|
| `NEXTAUTH_SECRET` | Zufälliger String, generieren mit `openssl rand -base64 32` |
| `NEXTAUTH_URL` | Basis-URL der App, z.B. `http://localhost:3000` |

### OAuth-Provider

Mindestens einen Provider konfigurieren. Leere Strings für nicht genutzte Provider sind erlaubt.

**Discord** (empfohlen für lokale Entwicklung)
1. App erstellen unter https://discord.com/developers/applications
2. Unter *OAuth2 → Redirects* hinzufügen: `http://localhost:3000/api/auth/callback/discord`
3. Client ID und Secret kopieren

| Variable | Wert |
|---|---|
| `DISCORD_CLIENT_ID` | Client ID aus dem Discord Developer Portal |
| `DISCORD_CLIENT_SECRET` | Client Secret aus dem Discord Developer Portal |

**Google**
1. Projekt in der Google Cloud Console anlegen: https://console.cloud.google.com
2. *APIs & Services → Credentials → OAuth 2.0 Client IDs* erstellen
3. Autorisierte Redirect URI: `http://localhost:3000/api/auth/callback/google`

| Variable | Wert |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID |
| `GOOGLE_CLIENT_SECRET` | Client Secret |

**GitHub**
1. OAuth App erstellen unter https://github.com/settings/developers
2. Authorization callback URL: `http://localhost:3000/api/auth/callback/github`

| Variable | Wert |
|---|---|
| `GITHUB_CLIENT_ID` | Client ID |
| `GITHUB_CLIENT_SECRET` | Client Secret |

### Pusher

1. Account erstellen und neue App anlegen unter https://pusher.com
2. Im Pusher-Dashboard unter *App Settings*: **Enable client events** aktivieren
3. Unter *Webhooks*: neuen Webhook hinzufügen (siehe unten)

| Variable | Wo zu finden |
|---|---|
| `NEXT_PUBLIC_PUSHER_APP_ID` | Pusher Dashboard → App Keys |
| `NEXT_PUBLIC_PUSHER_APP_KEY` | Pusher Dashboard → App Keys |
| `NEXT_PUBLIC_PUSHER_CLUSTER` | Pusher Dashboard → App Keys (z.B. `eu`) |
| `PUSHER_SECRET` | Pusher Dashboard → App Keys |

**Pusher Webhook konfigurieren** (für Disconnect-Erkennung):
- URL: `https://<dein-proxy>/pusher_poker_existence`
- Events: *Channel existence*

> Ohne Webhook und Proxy-Server läuft das Spiel, aber Spieler werden bei Tab-Schließen nicht automatisch aus Lobbys entfernt.

### Proxy / Socket-Server

Der Socket-Server verbindet sich per WebSocket mit einem Proxy-Dienst, der externe HTTP-Anfragen (Pusher Webhooks, Timer-Callbacks) an die lokal laufende Next.js-App weiterleitet.

| Variable | Beschreibung |
|---|---|
| `PROXY_URL` | WebSocket-URL des Proxy-Diensts (Format: `wss://host/ws`) |
| `PROXY_SECRET` | Shared Secret zur Authentifizierung beim Proxy |

> Für lokale Entwicklung ohne Webhook-Handling können `PROXY_URL` und `PROXY_SECRET` auf beliebige Platzhalterwerte gesetzt werden. Der Socket-Server muss dann nicht gestartet werden.

---

## Projektstruktur

```
src/
├── code/           # Reine Spiellogik (unabhängig von DB und UI)
│   ├── cards.ts        # Kartendecks und Hand-Evaluierung
│   ├── classes/        # MPGameState, MPLobby, MPPlayer, MPUser
│   └── game_data.ts    # Zod-Schemas für Spielzustand
├── components/     # React-Komponenten
│   ├── table_old.tsx   # Spieltisch-UI
│   ├── timer.tsx       # Countdown-Timer
│   └── layout.tsx      # Navigation und Layout
├── pages/          # Next.js-Seiten und API-Routes
│   ├── index.tsx       # Startseite
│   ├── lobby/[id]/     # Lobby- und Spielseite
│   ├── social.tsx      # Freundesliste
│   ├── settings.tsx    # Einstellungen
│   └── api/            # REST-Endpoints (Pusher-Webhooks, Timer)
├── server/         # Backend
│   ├── api/routers/    # tRPC-Router (game, lobby, user)
│   ├── auth.ts         # NextAuth-Konfiguration
│   ├── db.ts           # Prisma-Client
│   └── pusher.ts       # Pusher-Server-Client
└── rlibs/
    └── socket/     # Rust WebSocket-Client (Webhook-Proxy)
```

---

## Verfügbare Scripts

| Script | Beschreibung |
|---|---|
| `pnpm dev` | Entwicklungsserver starten (Next.js) |
| `pnpm build` | Produktions-Build erstellen |
| `pnpm start` | Produktions-Build ausführen |
| `pnpm socket` | Rust Socket-Server starten |
| `pnpm studio` | Prisma Studio öffnen (Datenbank-Browser) |
| `pnpm lint` | ESLint ausführen |
| `pnpm format` | Prettier ausführen |

---

## Spielablauf

1. **Einloggen** via Discord, Google oder GitHub
2. **Lobby erstellen** (privat) oder **Spiel beitreten** (öffentlich)
3. Bei öffentlichen Lobbys startet das Spiel automatisch, sobald ≥ 2 Spieler da sind (10-Sekunden-Countdown)
4. Bei privaten Lobbys kann der Owner das Spiel manuell starten, sobald ≥ 2 Spieler da sind
5. Texas Hold'em wird gespielt — Setzen, Checken, Folden
6. Nach Spielende startet automatisch eine neue Runde (Blinds rotieren)

---

## Bekannte Einschränkungen

- Die Spieleranzahl pro Lobby ist auf 10 begrenzt (`player_max_amount` in `src/code/constants.ts`)
- Das Mindest-Startkapital beträgt 1000 Chips (in `prisma/schema.prisma` als Default)
- Der automatische Disconnect nach Tab-Schließen funktioniert nur mit konfiguriertem Proxy und Socket-Server
