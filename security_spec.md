# Security Specification — SPLENDID AI

## 1. Data Invariants
1. All chat headers under `/users/{userId}/chats/{chatId}` belong strictly to the authenticated, email-verified user whose `request.auth.uid == userId`, with `data.userId == request.auth.uid` immutable.
2. All chat messages under `/users/{userId}/chats/{chatId}/messages/{messageId}` belong strictly to `request.auth.uid == userId`, must reference an existing or batched parent chat (`getAfter(...)`) owned by `request.auth.uid`, and lock `id`, `chatId`, `userId`, and `createdAt` as immutable.
3. Cross-chat bookmark queries via `collectionGroup('messages')` (`/{path=**}/messages/{messageId}`) are strictly read-only (`get`, `list`) and require verified email plus `existing().userId == request.auth.uid`.
4. All memories (`/users/{userId}/memories/{memoryId}`), templates (`/users/{userId}/templates/{templateId}`), and settings (`/users/{userId}/settings/{settingId}`) belong strictly to `request.auth.uid == userId`, with `userId` and `createdAt` immutable.
5. Document IDs (`userId`, `chatId`, `messageId`, `memoryId`, `templateId`, `settingId`) must match `^[a-zA-Z0-9_\-]+$` and be 1..128 characters.
6. Every string, number, and array field has strict `.size()` and range bounds matching `firebase-blueprint.json` (`title`: 1..200, `content` on Message: 0..60000, `imageUrl`: 0..750000, `memory.content`: 1..500, `template.content`: 1..4000, `tags`: <= 10 items).
7. All `createdAt` and `updatedAt` timestamps must equal `request.time` on creation, and `createdAt` is immutable on update while `updatedAt == request.time`.
8. Shadow fields ("ghost fields") are rejected via `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.

## 2. Adversarial "Dirty Dozen" Payloads
1. Cross-user chat/message read or write (`userId = "victim_uid"`, `auth.uid = "attacker_uid"`).
2. Unverified email (`email_verified = false`) attempting create/update or `collectionGroup` list.
3. Identity spoofing (`userId` in Chat or Message payload != `request.auth.uid`).
4. Shadow field injection (`isAdmin: true` or `extra: "hack"` in Chat, Message, Memory, Template, or Setting).
5. Oversized or malformed ID injection (`chatId` or `messageId` > 128 chars or containing `/` / `$`).
6. Orphaned message creation (`messages/{messageId}` created under a nonexistent or someone else's `chatId`).
7. Oversized message body (`content` > 60000 chars) or oversized `imageUrl` (> 750000 chars).
8. Invalid message role (`role: "system"`) or invalid memory/template category (`category: "override"`).
9. Negative or absurd counter spoofing (`messageCount: -1` or `bookmarkCount: 999999` on Chat).
10. Timestamp tampering (`createdAt` or `updatedAt` set to client-forged timestamp != `request.time`).
11. Immutable field mutation (`chatId`, `userId`, or `createdAt` modified on message update).
12. Cross-tenant `collectionGroup('messages')` query attempting to list messages without `where('userId', '==', request.auth.uid)`.
