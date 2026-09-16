# PokerCat – Self-Hosted Setup auf diesem VPS

Vollständig selbst gehostet, keine Cloud-Dienste. Domain: **https://poker.fajanzen.de**

## Komponenten

| Was | Wie | Port (nur localhost) |
|---|---|---|
| App (Next.js) | pm2-Prozess `pokercat` | `127.0.0.1:3000` |
| Datenbank | Docker `pokercat-crdb` (CockroachDB, single-node insecure) | `127.0.0.1:26257`, UI `127.0.0.1:8280` |
| Realtime | Docker `pokercat-soketi` (Pusher-kompatibel) | `127.0.0.1:6001` |
| Reverse Proxy / TLS | nginx + Let's Encrypt | 80/443 |

Datenbank-Daten liegen im Docker-Volume `pokercat-crdb-data` (bleibt bei Container-Neustart erhalten).

## Konfiguration

- `.env` im Projekt-Root (nicht in git) – enthält DB-URL, NextAuth-Secret, Discord-Keys, Soketi-Keys.
- Code nutzt Soketi statt Pusher-Cloud über die optionalen Env-Vars
  `PUSHER_HOST` / `NEXT_PUBLIC_PUSHER_HOST` etc. (siehe `src/env.mjs`).
- nginx-Config: `deploy/nginx-poker.fajanzen.de.conf` → `/etc/nginx/sites-available/poker.fajanzen.de`
  (certbot hat die SSL-Blöcke ergänzt). Der `location /app/`-Block leitet WebSockets an Soketi.
- Soketi-Webhook (Disconnect-/Lobby-Cleanup) ist als Container-Env gesetzt und ruft
  `https://poker.fajanzen.de/api/pusher_poker_existence`.

## Container starten (falls mal weg)

```bash
docker start pokercat-crdb pokercat-soketi
```

Beide haben `--restart unless-stopped`, starten also nach Reboot automatisch.

## Updates deployen

```bash
cd /home/noel/dev/PokerCat
git pull
export PATH="$HOME/.npm-global/bin:$PATH"
pnpm install
pnpm exec prisma db push      # nur wenn sich das Schema geändert hat
pnpm build
pm2 restart pokercat
```

## Logs

```bash
pm2 logs pokercat
docker logs -f pokercat-soketi
docker logs -f pokercat-crdb
```

## Neustart-Persistenz

pm2 speichert die Prozessliste (`pm2 save`). Für Autostart nach Reboot einmalig:

```bash
pm2 startup
# ausgegebene sudo-Zeile ausführen
```
