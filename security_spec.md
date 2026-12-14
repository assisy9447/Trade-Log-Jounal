# AETHER QUANT Security Specification (Phase 0 TDD)

## 1. Data Invariants & Master Source of Truth
- **Master Source of Truth**: `/users/{userId}` is the root workspace document for each authenticated trader. Every subcollection (`/trades/{tradeId}`, `/accounts/{accountId}`, `/stacks/{stackId}`, `/ledger/{entryId}`) derives ownership from `/users/{userId}` (`ownerId == request.auth.uid`).
- **Strict Private Isolation**: No cross-user reads or writes are permitted. Listing `/users` is forbidden. Listing any subcollection explicitly validates `request.auth.uid == userId && resource.data.ownerId == request.auth.uid` with zero `get()`/`exists()` calls inside `allow list`.
- **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
- **Path Variable Hardening**: Every single-doc operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars).
- **Schema & Size Hardening**: Every string has explicit `.size()` bounds; every array has explicit `.size() <= MAX` bounds and index-0 type check; strict `hasAll`/`hasOnly` on create and `affectedKeys().hasOnly(...)` on action-based updates.
- **Immortal Fields & Server Timestamps**: `ownerId` and `createdAt` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
- **Note on Status Field**: In a personal trading journal, `PropAccount.status` (`Running`, `Funded`, `Passed`, `Breached`) is user-correctable via the UI dropdown if misclicked, so it is validated strictly against the enum allowlist rather than permanently locked.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous/unauthenticated `get` on `/users/u1/trades/t1`.
2. **Cross-User Read (PII/Data Leak)**: Authenticated user `u2` attempting `get` or `list` on `/users/u1/trades`.
3. **Identity Spoofing on Create**: User `u1` creating `/users/u1/trades/t1` with `ownerId: "u2"`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting `create` on `/users/u1`.
5. **Shadow / Ghost Field Injection (Create)**: Creating `/users/u1/accounts/a1` with extra field `isAdmin: true`.
6. **Shadow / Ghost Field Injection (Update)**: Updating `/users/u1/trades/t1` with extra field `role: "superadmin"`.
7. **Immortal Field Tampering**: Updating `/users/u1/trades/t1` to mutate `ownerId` or `createdAt`.
8. **Client-Spoofed Timestamp**: Creating `/users/u1/ledger/l1` with a past/future client timestamp instead of `request.time`.
9. **ID Poisoning**: Creating `/users/u1/trades/bad$id/../../../x` or a 200-char document ID.
10. **Value Poisoning (Type/Size)**: Updating `/users/u1/trades/t1` with `notes` exceeding 5000 chars or `rating: 99`.
11. **Array Exhaustion**: Creating `/users/u1/trades/t1` with `screenshots` array containing 5 items (exceeding max 2) or `tags` containing 30 items (exceeding max 20).
12. **Orphaned Subcollection Write**: Creating `/users/u1/trades/t1` when parent workspace `/users/u1` does not exist.
