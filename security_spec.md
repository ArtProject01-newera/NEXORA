# ArtDesk ID & Cloud Sync Security Specification

## 1. Data Invariants
- Every document under `/users/{userId}` and its subcollections belongs exclusively to `request.auth.uid == userId`.
- Document IDs must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
- PII (`email`) lives strictly inside owner-only `/users/{userId}`; no blanket reads or public listings are allowed.
- `ownerId`, `artDeskId`, and `createdAt` are immutable after creation.
- Timestamps (`createdAt`, `lastLogin`, `lastActive`, `updatedAt`) are validated strictly against `request.time`.
- Cloud Sync (`preferences`) never accepts base64 wallpaper blobs or unbounded arrays (`shortcuts.size() <= 40`, `pinnedStartIds.size() <= 30`, `pinnedTaskbarIds.size() <= 20`).
- Cloud Sync, device writes, and profile mutations require `request.auth.token.email_verified == true`.
- Login history entries are append-only (no client updates).

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-tenant read**: User B attempts `get /users/userA`. Expected: `PERMISSION_DENIED`.
2. **Identity spoofing**: User A creates `/users/userA` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
3. **Shadow/ghost field**: User A writes `/users/userA` with extra field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
4. **Immutable field overwrite**: User A updates `/users/userA` changing `artDeskId`. Expected: `PERMISSION_DENIED`.
5. **Unverified sync write**: Unverified user writes `/users/userA/sync/preferences`. Expected: `PERMISSION_DENIED`.
6. **Spoofed timestamp**: User A sets `updatedAt: "2020-01-01T00:00:00Z"` instead of `request.time`. Expected: `PERMISSION_DENIED`.
7. **ID poisoning**: User A writes `/users/userA/devices/<150-char-invalid-id>`. Expected: `PERMISSION_DENIED`.
8. **Value poisoning**: User A sets `windowOpacity: 9999` or `theme: "rainbow"`. Expected: `PERMISSION_DENIED`.
9. **Unbounded array DoW**: User A sends `shortcuts` with 100 items. Expected: `PERMISSION_DENIED`.
10. **Blanket list scraping**: User A lists `/users`. Expected: `PERMISSION_DENIED`.
11. **History tampering**: User A updates `/users/userA/loginHistory/entry1`. Expected: `PERMISSION_DENIED`.
12. **Type confusion**: User A sets `cloudSyncEnabled: "yes"` instead of boolean. Expected: `PERMISSION_DENIED`.
