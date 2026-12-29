# TripGenie Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **No Plain-Text Passwords**: User passwords are handled solely by Firebase Authentication; neither `users` nor `publicUsers` nor `usernames` may store password fields.
2. **PII Isolation**: `email` lives strictly inside `/users/{userId}` where only `request.auth.uid == userId` can read or write. Blanket `allow list` on `/users`, `/publicUsers`, `/usernames`, and `/inviteCodes` is forbidden.
3. **Master Gate Membership**: Every trip subcollection (`members`, `expenses`, `settlements`, `tasks`, `itinerary`) enforces synchronous membership lookup via `exists(/databases/$(database)/documents/trips/$(tripId)/members/$(request.auth.uid))`.
4. **Immutable Ownership & IDs**: `uid`, `tripId`, `createdBy`, `createdAt`, `fromUserId`, `toUserId`, and `invitationCode` cannot be modified after creation.
5. **Exact Financial Integrity**: `totalBudget` and `amountInMinorUnits` must be positive integers (`is int && > 0`).
6. **Two-Step Settlement Terminal Lock**: Settlements must start as `status: 'marked_paid'`. Only `toUserId` (the receiver) can transition `marked_paid` -> `confirmed`. Once `confirmed`, updates and deletes are permanently denied.
7. **Admin-Only Member Removal & AI Task Distribution**: Only a trip member with `role == 'admin'` can remove other members (and cannot remove themselves) or batch-reassign tasks via AI approval.
8. **Server Timestamps**: All `createdAt`, `updatedAt`, `paidAt`, and `confirmedAt` fields on write must equal `request.time`.
9. **Path Variable & Payload Size Hardening**: Every single-document ID must pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), every string checks `.size()`, and every array checks `.size() <= MAX`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-User PII Read**: User B executes `get('/users/userA')` -> `PERMISSION_DENIED`.
2. **User Scraping List**: User B executes `list('/users')` or `list('/publicUsers')` -> `PERMISSION_DENIED`.
3. **Password / Shadow Field Injection**: User A creates `/users/userA` with extra field `password: "secret"` or `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Username Hijacking**: User B writes `/usernames/rahul` when it already belongs to User A -> `PERMISSION_DENIED`.
5. **Invite Code Enumeration**: User B executes `list('/inviteCodes')` -> `PERMISSION_DENIED`.
6. **Privilege Escalation on Trip Join**: User B joins `/trips/trip1/members/userB` with `role: 'admin'` -> `PERMISSION_DENIED`.
7. **Wrong Invite Code Join**: User B joins `/trips/trip1/members/userB` with bogus `inviteCode: 'WRONG'` -> `PERMISSION_DENIED`.
8. **Non-Member Expense Read/Write**: Non-member User C reads or writes `/trips/trip1/expenses/exp1` -> `PERMISSION_DENIED`.
9. **Float / Negative Expense Poisoning**: Member User A creates expense with `amountInMinorUnits: -500` or `12.5` -> `PERMISSION_DENIED`.
10. **Self-Confirmed Settlement**: Payer User B creates settlement with `status: 'confirmed'` or updates their own `marked_paid` settlement to `confirmed` -> `PERMISSION_DENIED`.
11. **Terminal State Reopening**: Receiver User A updates or deletes a settlement whose `status == 'confirmed'` -> `PERMISSION_DENIED`.
12. **Oversized Path ID / String Injection**: Attacker writes document ID longer than 128 characters or `title` longer than 100 characters -> `PERMISSION_DENIED`.
