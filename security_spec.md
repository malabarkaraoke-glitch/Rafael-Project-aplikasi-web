# Security Specification & TDD Audit Plan (NexCode Studio Firestore)

## Data Invariants
1. **User Profile Isolation (`/users/{userId}`)**: A user profile document contains PII (`email`) and may only be read, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`. No blanket signed-in reads or list scraping are permitted.
2. **Studio Snapshots Ownership (`/users/{userId}/studioSnapshots/{snapshotId}`)**: Every snapshot belongs strictly to its parent `{userId}`, must declare `data.uid == request.auth.uid`, must exist under an already-existing parent profile or authenticated owner, and must preserve `uid` and `createdAt` immutably on update.
3. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
4. **Strict Key & Size Enforcement**: Every string field has an explicit `.size()` bound, arrays (`tags`) are bounded to `<= 8` string items, and extra shadow fields (like `role`, `isAdmin`, `plan`) are rejected via `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write on `/users/{userId}` -> `PERMISSION_DENIED`.
2. Unverified email user writing to `/users/{userId}` -> `PERMISSION_DENIED`.
3. Cross-user `get` or `list` on another user's `/users/{otherUid}` -> `PERMISSION_DENIED`.
4. Cross-user `create`/`update`/`delete` on `/users/{otherUid}/studioSnapshots/{id}` -> `PERMISSION_DENIED`.
5. Shadow field injection (`role: "owner"`, `isAdmin: true`) on `/users/{userId}` -> `PERMISSION_DENIED`.
6. Client-forged `createdAt` or `updatedAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`.
7. Mutating immutable `uid` or `createdAt` during `update` -> `PERMISSION_DENIED`.
8. Resource poisoning with oversized `title` (> 120 chars) or `summary` (> 2000 chars) -> `PERMISSION_DENIED`.
9. Malicious `snapshotId` path injection exceeding 128 chars or containing invalid symbols -> `PERMISSION_DENIED`.
10. Unbounded `tags` array (> 8 items) or non-string first element -> `PERMISSION_DENIED`.
11. Invalid `preferredModel` or `type` enum value outside allowlist -> `PERMISSION_DENIED`.
12. Accessing arbitrary unmapped collection `/secret/{docId}` -> `PERMISSION_DENIED` (catch-all deny).
