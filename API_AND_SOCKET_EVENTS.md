# API & Socket Events

## HTTP Endpoints (`apps/server` & `apps/cf-worker`)

### Health & Catalog
- `GET /health` — Service health probe (`{ ok: true, service, timestamp }`)
- `GET /health/db` — Database connectivity check (Prisma / Supabase / DO SQLite)
- `GET /api/games` — Returns `GAME_CATALOG` (24 games)
- `GET /api/rooms/public` — Lists open public rooms
- `GET /api/rooms/new-code` *(CF Worker)* — Allocates a random 6-char room code

### Authentication (`/api/auth/*`)
- `POST /api/auth/guest` — Create signed guest session token
- `POST /api/auth/register` — Register with email, username, display name, password
- `POST /api/auth/login` — Sign in with email & password
- `POST /api/auth/google` — Verify Google ID token (`GOOGLE_CLIENT_ID` supports comma-separated Web + Android IDs; fails closed `503` if unset)
- `POST /api/auth/supabase` — Exchange verified Supabase Auth access token (used by mobile Gmail sign-in)
- `GET /api/auth/me` — Fetch current authenticated profile (`Authorization: Bearer <token>`)
- `PATCH /api/auth/profile` — Update `displayName` and `avatarId`
- `DELETE /api/auth/account` — Permanently delete user account & relations

### Friends, Invites & Push (`/api/friends/*`)
- `GET /api/friends` — List accepted friends, incoming & outgoing requests
- `GET /api/friends/search?q=` — Search by `username` / `displayName` (emails are never exposed in search)
- `POST /api/friends/request` — Send friend request (auto-accepts mutual pending requests)
- `POST /api/friends/accept` — Accept an existing pending request (`404` if none exists)
- `POST /api/friends/decline` — Decline pending request
- `DELETE /api/friends/:friendId` — Remove friend
- `GET /api/friends/invites` — Fetch active room invites
- `DELETE /api/friends/invites/:inviteId` — Dismiss invite
- `GET /api/friends/push/vapid-key` *(Render)* — Public VAPID key for Web Push
- `POST / DELETE /api/friends/push/subscribe` *(Render)* — Manage Web Push subscription
- `POST / DELETE /api/friends/push/expo/subscribe` — Manage Expo Push token
- `POST /api/friends/push/test` — Send test notification

### Voice SFU & WebSocket (`apps/cf-worker`)
- `GET /api/sfu/status` — Check SFU availability and monthly free-tier safety cap
- `POST /api/sfu/sessions/new`, `POST /api/sfu/sessions/:id/tracks/new`, `PUT /api/sfu/sessions/:id/renegotiate`, `PUT /api/sfu/sessions/:id/tracks/close` — Auth-gated (`Authorization: Bearer <roomOrUserToken>`) & rate-limited Cloudflare Realtime proxy
- `GET /ws?room=CODE` — Per-room WebSocket upgrade to `RoomDurableObject`

## Real-Time Events (`packages/shared/src/events/index.ts`)

### Client → Server
- **Rooms & Lifecycle**: `room:create`, `room:join`, `room:leave`, `player:reconnect`, `room:ready`, `room:profile:update`, `room:settings:update`, `room:host:transfer`, `room:kick`, `room:bot:add`, `room:bot:remove`
- **Games**: `game:select`, `game:start`, `game:action`, `game:submit`, `game:vote`, `game:end`, `game:return-lobby`, `game:rematch` *(CF Worker)*
- **Chat & Social**: `chat:send`, `reaction:send`, `submission:report`, `auth:identify`, `room:invite:send` *(accepted friends only)*
- **Doodl Drawing**: `doodl:drawing:start`, `doodl:drawing:move`, `doodl:drawing:end`, `doodl:drawing:undo`, `doodl:drawing:redo`, `doodl:drawing:clear`
- **Voice Signaling**: `voice:join`, `voice:leave`, `voice:mute`, `voice:speaking`, `voice:offer`, `voice:answer`, `voice:ice-candidate`, `voice:sfu:publish` *(CF Worker)*

### Server → Client
- **Rooms & Chat**: `room:updated`, `room:player:joined`, `room:player:left`, `room:kicked`, `room:error`, `chat:message`, `reaction:received`
- **Games & Private State**: `game:started`, `game:updated`, `game:results`, `game:kings:private`, `game:imposter:private`, `game:doodl:private`, `game:uno:private`
- **Doodl**: `doodl:drawing:start`, `doodl:drawing:move`, `doodl:drawing:end`, `doodl:drawing:sync`, `doodl:drawing:clear`, `doodl:guess:feedback`
- **Social**: `room:invite:received`, `friend:request:received`, `friend:request:accepted`
- **Voice**: `voice:participants`, `voice:participant:joined`, `voice:participant:left`, `voice:participant:updated`, `voice:offer`, `voice:answer`, `voice:ice-candidate`, `voice:sfu:track`, `voice:sfu:removed`
