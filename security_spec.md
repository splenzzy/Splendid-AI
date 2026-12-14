# Security Specification — SPLENDID AI

## 1. Data Invariants
1. All chats under `/users/{userId}/chats/{chatId}` belong strictly to the authenticated, email-verified user whose `request.auth.uid == userId`, and `data.userId == request.auth.uid` is immutable.
2. All memories under `/users/{userId}/memories/{memoryId}` belong strictly to `request.auth.uid == userId`, with `data.userId == request.auth.uid` immutable.
3. Document IDs (`userId`, `chatId`, `memoryId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. Every string field has strict `.size()` upper/lower bounds matching `firebase-blueprint.json` (`title`: 1..200, `content`: 1..500, `category`: enum, `source`: enum).
5. `messages` array on a chat document is strictly bounded (`<= 150` items) and validated when non-empty.
6. Optional `tags` arrays on Chat and PromptTemplate documents are bounded (`<= 10` items), with validated `{ id, label, color }` maps restricted to `['indigo', 'cyan', 'emerald', 'amber', 'rose', 'violet']` and label length `1..24`.
7. All `createdAt` and `updatedAt` timestamps must equal `request.time` on creation, and `createdAt` is immutable on update while `updatedAt == request.time`.
8. Shadow fields ("ghost fields") are rejected via `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.

## 2. Adversarial "Dirty Dozen" Payloads
1. Cross-user chat read/write (`userId = "victim_uid"`, `auth.uid = "attacker_uid"`).
2. Unverified email (`email_verified = false`) attempting create/update.
3. Identity spoofing (`userId` in payload != `request.auth.uid`).
4. Shadow field injection (`isAdmin: true` or `extra: "hack"` in Chat or Memory create/update).
5. Oversized ID injection (`chatId` > 128 chars or containing `/` / `$`).
6. Oversized title (> 200 chars) or empty title (`""`) on Chat.
7. Oversized memory content (> 500 chars) or empty content (`""`).
8. Invalid memory category (`category: "system_override"`).
9. Unbounded `messages` array (> 150 elements) causing document bloat.
10. Timestamp tampering (`createdAt` or `updatedAt` set to client-forged timestamp != `request.time`).
11. Immutable field mutation (`userId` or `createdAt` modified on update).
12. Blanket unauthenticated or cross-tenant `list` query on `/users/{otherUid}/chats` or `/users/{otherUid}/memories`.
