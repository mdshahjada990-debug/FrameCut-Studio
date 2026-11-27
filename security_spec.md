# Firestore Security Specification

## 1. Data Invariants
1. All documents under `/users/{userId}/private/profile` and `/users/{userId}/projects/{projectId}` belong strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. `UserProfile.uid` and `VideoProject.ownerId` must equal `request.auth.uid` on creation and are immutable on update.
3. `createdAt` must equal `request.time` on creation and remain unchanged on update; `updatedAt` must equal `request.time` on both creation and update.
4. All path IDs (`userId`, `projectId`) must pass `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. `tracks` is bounded to `<= 10` items and `clips` is bounded to `<= 60` items to prevent document exhaustion; string fields have explicit `.size()` caps.
6. Unverified email tokens (`email_verified == false`) and unauthenticated callers are denied all reads and writes.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/u1/projects/p1`.
2. Cross-user read: `u2` attempting `get` or `list` on `/users/u1/projects`.
3. Cross-user write: `u2` creating `/users/u1/projects/p1` with `ownerId: "u2"`.
4. Identity spoofing: `u1` creating `/users/u1/projects/p1` with `ownerId: "u2"`.
5. Unverified email write: `u1` with `email_verified: false` creating a project.
6. Shadow / Ghost field injection: `u1` adding `isProAdmin: true` to a project create or update.
7. Path variable poisoning: `projectId` containing invalid characters (`p1/../admin`) or > 128 chars.
8. Oversized title / DoS payload: `title` > 120 chars or `clips` > 60 items.
9. Client timestamp spoofing: `createdAt` or `updatedAt` set to a forged client date instead of `request.time`.
10. Immutable field mutation: `u1` updating `ownerId` or `createdAt` on an existing project.
11. Type poisoning: `u1` updating `fps` to `"60"` (string) or `aspectRatio` to `"21:9"` (outside allowlist).
12. PII leakage: `u2` attempting `get` on `/users/u1/private/profile`.
