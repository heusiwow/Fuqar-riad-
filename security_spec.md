# APEX Firestore Security Specification

## 1. Data Invariants
1. **Role-Based Access Control (RBAC)**:
   - Athletes own their `/users/{userId}` workspace and subcollections (`customExercises`, `exerciseNotes`, `workouts`, `programs`, `activeSession`, `sessions`, `personalRecords`, `goals`, `measurements`, `macros`, `reminders`).
   - Coaches can read linked athletes' training records (`workouts`, `programs`, `sessions`, `personalRecords`, `goals`), post `coachFeedback` on completed sessions, send `coachAssignments`, and send `coach_feedback` / `program_change` / `team_announcement` / `checkin_reminder` / `subscription_alert` alerts.
   - Developer console privileges (`isAdmin`) are strictly restricted exclusively to the verified developer account (`fuqarriad@gmail.com`). Self-escalation to `gym_admin` or post-onboarding self-switching from `athlete` to `coach` is denied.
   - Developer live monitoring (`/users` collection `list`) and moderation/subscription controls (`accountStatus`, `banReason`, `bannedAtIso`, `coachSubscriptionStatus`, `coachSubscriptionEndsAt`, `coachSubscriptionPlan`, `coachSubscriptionNotes`, `coachSubscriptionUpdatedAt`) are restricted strictly to `isAdmin()`. Banned accounts are blocked from coach mutations (`isNotBanned()`).
   - Coach usernames in `/coachUsernames/{username}` are strictly coach-only (`users/{uid}.role in ['coach', 'gym_admin']`), uniquely keyed by lowercase `^[a-z0-9_]{3,30}$`, contain zero personal email/phone PII, and allow `list` only where `isActive == true`.
   - Supported gyms across all 18 Iraq governorates in `/supportedGyms/{gymId}` can be listed only when `isActive == true` (or by developer), contain zero personal email/phone PII, and can only be created/updated/deleted by the verified developer account.
   - Gym coach contact details in `/supportedGymContacts/{gymId}` are restricted to verified signed-in users (`isActive == true` or developer) and written only by the verified developer account.
   - Consent-based join requests in `/coachJoinRequests/{requestId}` are strictly scoped to `course_and_personal_only` membership, created only by the requesting athlete for an existing active supported gym OR an active coach `@username` directory entry, and accepted/rejected only by the assigned coach (if not banned) or managed by developer. Coach acceptance creates/activates the corresponding `/coachingLinks/{linkId}` entry with trainee name, email, gym, and timestamps.
   - Permanent printable Coach QR profiles in `/coachCodes/{coachCode}` restrict `list`, `create`, and non-admin `update` to the owning non-banned `coachId == request.auth.uid`, while allowing `isAdmin()` to toggle `isActive` and permitting `get` on exact code IDs so athletes can self-register into `/coachingLinks/{linkId}` only when `exists()` and `get(...).data.isActive == true && coachId == incoming().coachId`.
   - Gym accounting and subscription renewal records in `/gymSubscriptions/{subId}` restrict creation, modification, and deletion strictly to the verified developer (`isAdmin()`), while allowing only the assigned coach (`coachId == request.auth.uid`), the subscribed athlete (`athleteUid == request.auth.uid`), or developer to read records.
   - Internal coach team staff in `/coachTeamMembers/{memberId}` restrict all reads and writes strictly to the owning non-banned coach (`coachId == request.auth.uid`) with validated role (`supervisor`, `coach`, `technician`) and staff sub-permissions.
2. **PII Isolation**: User private info stays in `/users/{userId}/private/info` (strict owner-only read/write). User directory listing on `/users` is restricted strictly to `isAdmin()`. Trainee email on `coachJoinRequests` and `coachingLinks` is visible strictly to the requesting trainee and the assigned coach (plus developer).
3. **Immutable History (Terminal State Locking)**: Completed workout logs in `/users/{userId}/sessions/{sessionId}` cannot have sets, weights, reps, duration, or volume modified after creation. Only authorized coaches adding `coachFeedback` or athletes stamping initial `coachId` on linkage are permitted.
4. **Query-Safe List Rules**: All `allow list` rules avoid `get()`/`exists()` lookups and enforce direct ownership, `isAdmin()`, or active status filters (`resource.data.isActive == true`).
5. **Temporal Integrity & Bounded Payloads**: `createdAt` and `updatedAt` are validated against `request.time`; all IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars); strings and lists are length-bounded.

## 2. Adversarial Protection Cases
1. Self-escalation by setting `role: "gym_admin"`, switching a finalized `athlete` account to `coach`, or writing `/supportedGyms` as non-developer -> `PERMISSION_DENIED`.
2. Athlete attempting to claim a `/coachUsernames/{username}` or set `coachUsername` on an athlete profile -> `PERMISSION_DENIED`.
3. Non-developer or coach attempting to modify `/gymSubscriptions`, self-renew `coachSubscriptionStatus`, unban themselves (`accountStatus`), or `list` `/users` -> `PERMISSION_DENIED`.
4. Banned coach attempting to write `/coachGroups`, `/coachAssignments`, `/coachCodes`, `/coachTeamMembers`, `/gymStores`, `/coachUsernames`, or accept `/coachJoinRequests` -> `PERMISSION_DENIED`.
5. Unlinked coach reading `/users/{athleteUid}/sessions` -> `PERMISSION_DENIED`.
6. Coach attempting to alter athlete's logged sets/reps/weights on completed session -> `PERMISSION_DENIED`.
7. Any coach or admin reading `/users/{uid}/private/info` -> `PERMISSION_DENIED`.
8. Unverified email user writing any collection -> `PERMISSION_DENIED`.
9. Timestamp spoofing or ghost field injection -> `PERMISSION_DENIED`.
10. Athlete spoofing a `/coachingLinks` join with a fake/inactive `coachCode` or spoofing a join request acceptance -> `PERMISSION_DENIED`.
11. Coach or athlete reading another coach's `/gymSubscriptions` or `/coachJoinRequests` records -> `PERMISSION_DENIED`.
