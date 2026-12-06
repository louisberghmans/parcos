# ParcOS

ParcOS is a private, mobile-first operating app for community parks and gardens.
It packages a private garden feed with photos and discussions, member access
and profile pictures, invitations, account recovery, managed areas, garden
beds and photos, events, attendance, and coordinator workflows into one small
self-hosted container.

## Quick start

Create a `.env` file:

```dotenv
PARCOS_ADMIN_USERNAME=admin
PARCOS_ADMIN_PASSWORD=replace-with-a-unique-password-of-12-or-more-characters
PARCOS_PORT=8080
PARCOS_VAPID_SUBJECT=mailto:your-contact@example.com
```

Then start the published image:

```sh
docker compose pull
docker compose up -d
```

Open `http://YOUR-SERVER:8080`, sign in as the administrator, and complete the
one-time setup wizard. It asks for the park name and the areas you want to
manage. `compose.yaml` defaults to a pinned release tag (`ghcr.io/louisberghmans/parcos:<version>`, currently `1.5.0`) rather than floating `latest`, so upgrades stay deliberate; set `PARCOS_IMAGE` in `.env` to choose another published tag or digest for amd64/arm64.

To verify the running server build after an upgrade, sign in as an administrator
and inspect **Administration → Server version and build** (shows backend version,
embedded commit/build timestamp when built from CI, loaded frontend build ID,
SQLite schema migration level, and uptime).

Administrators can configure the welcome, Today, and event images from
**Profile > App images**. These images are stored in the persistent data volume
and can be replaced or reset to ParcOS's neutral artwork at any time.

Menus and user-authored content support French, Dutch, and English. Until an
automated translator is configured, administrators can use the timestamped
JSON export/import flow described in
[docs/multilingual-content-workflow.md](docs/multilingual-content-workflow.md).

To build locally instead (optionally embedding commit and UTC build timestamp):

```sh
docker compose build --build-arg PARCOS_COMMIT="$(git rev-parse HEAD)" --build-arg PARCOS_BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
docker compose up -d
```

## Production deployment

Put ParcOS behind an HTTPS reverse proxy and set:

```dotenv
PARCOS_COOKIE_SECURE=true
PARCOS_TRUST_PROXY=true
```

With proxy trust enabled, invitation, recovery, calendar, and sharing links use
the HTTPS host from the current request; no domain or port is hardcoded. Leave
`PARCOS_BASE_URL` empty unless a non-proxy deployment needs it as a fallback.
Only enable proxy trust when the app port is reachable exclusively through that
proxy. The Compose service runs read-only, without Linux capabilities or new
privileges; only `/data` is writable.

Members can install ParcOS from their browser and configure a private daily
notification summary under **Profile > App and notifications**. Push requires
HTTPS; on iPhone or iPad, ParcOS must first be added to the Home Screen. ParcOS
generates its Web Push identity on first start and stores the private key only
in the SQLite data volume, so preserving the complete backup preserves existing
device subscriptions. Set `PARCOS_VAPID_SUBJECT` to a monitored `mailto:` or
HTTPS contact address for your installation.

## Data and backups

The `parcos-data` volume stores the SQLite database and private uploaded media.
Administrators can download a consistent, complete, versioned backup from
**Profile > Complete backup** without stopping the service. The export includes
private member information and password hashes and must be protected
accordingly. See [docs/backup-and-restore.md](docs/backup-and-restore.md) for
the exact offline validation, local restore test, Docker volume, and
disaster-recovery procedures.

## Development

ParcOS uses Node's built-in SQLite and one locked Web Push dependency:

```sh
PARCOS_ADMIN_PASSWORD=a-long-local-password npm start
npm test
```

Node 24.22.3 or newer is required. Set `PARCOS_SEED_DEMO=true` only when you
explicitly want the historical demo dataset.

## Roadmap

See the [ParcOS roadmap](docs/roadmap.md) for shipped capabilities, near-term
priorities, later product phases, and the open decisions where field feedback is
most useful.

## Security

Sessions and one-time tokens are stored as hashes, passwords use scrypt,
authenticated writes require CSRF tokens, private areas and photos are enforced
server-side, and browser responses use a restrictive content security policy.
See [SECURITY.md](SECURITY.md) for deployment guidance and private reporting.

## License

Copyright (C) 2026 Louis Berghmans. ParcOS is free software licensed under the
GNU General Public License v3.0 or later. See [LICENSE](LICENSE).
