# Security Specification: Aptitude Topic Tracker

## 1. Data Invariants

1. **Unique Topic-Batch Pairing**: Every document in `topicCompletions/{recordId}` MUST have `recordId == batchId + '__' + topicId`. Duplicate records for the same topic and batch are mathematically impossible.
2. **Relational Referential Integrity**:
   - Every `Batch` MUST reference an existing `TrainingCentre` (`trainingCentreId`) and an existing `Trainer` (`trainerId`).
   - Every `TopicCompletion` MUST reference an existing `Batch` (`batchId`) and an existing `Topic` (`topicId`), and its `trainingCentreId`, `trainerId`, and `trainerEmail` MUST match the parent `Batch`.
3. **Role-Based Access Control (RBAC)**:
   - Admin status is strictly verified via a verified bootstrapped admin email (`kondaparthisai.chander@nxtwave.co.in` with `email_verified == true`) or membership in `/admins/{uid}`.
   - Users can NEVER self-assign `role: 'admin'` in `/users/{uid}` or create their own `/admins/{uid}` document.
   - Trainers can ONLY read and mutate `batches` and `topicCompletions` where `trainerEmail == request.auth.token.email.lower()`.
   - Trainers cannot modify `topicCompletions` belonging to an `Archived` batch; only Administrators can override archived batch records.
4. **PII Isolation**:
   - `/users/{uid}` and `/userSettings/{uid}` are readable ONLY by the document owner (`uid == request.auth.uid`) or an Administrator.
   - `/trainers/{trainerId}` (contains trainer email) is readable ONLY by an Administrator or the matched trainer (`email == request.auth.token.email.lower()`).
5. **Temporal Integrity & Immutability**:
   - `createdAt` and `updatedAt` (and `timestamp` on `activityLogs`) MUST equal `request.time` on create/update.
   - Immutable identifiers (`id`, `uid`, `batchId`, `topicId`, `createdAt`, `createdByUid`) cannot be mutated on update.
6. **Strict Schema Keys & Payload Bounds**:
   - Every write enforces `keys().hasAll(...) && keys().hasOnly(...)` and bounded `.size()` checks on every string field, preventing shadow fields and denial-of-wallet payload poisoning.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Admin Escalation**: Unprivileged user attempts to create `/users/{uid}` with `role: "admin"`. Expected: `PERMISSION_DENIED`.
2. **Admin Collection Spoofing**: Non-admin user attempts to write `/admins/{uid}`. Expected: `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: Request with admin email but `email_verified: false` attempts to list `/trainers`. Expected: `PERMISSION_DENIED`.
4. **Cross-Trainer Batch Read**: Trainer A attempts to `get` or `list` a batch belonging to Trainer B. Expected: `PERMISSION_DENIED`.
5. **Cross-Trainer Completion Tampering**: Trainer A attempts to update a `topicCompletions` record belonging to Trainer B's batch. Expected: `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Authenticated trainer includes ghost key `isApproved: true` when updating a `topicCompletions` status. Expected: `PERMISSION_DENIED`.
7. **ID Poisoning (1.5KB Document ID)**: Attacker attempts to create `/topics/{200-char-invalid-id}` with invalid characters or length > 128. Expected: `PERMISSION_DENIED`.
8. **Duplicate / Mismatched Composite Key**: Client attempts to create `/topicCompletions/custom_random_id` instead of `{batchId}__{topicId}`. Expected: `PERMISSION_DENIED`.
9. **Orphaned Completion Record**: Client attempts to create a `topicCompletions` document pointing to a non-existent `batchId` or `topicId`. Expected: `PERMISSION_DENIED`.
10. **Archived Batch Mutation by Trainer**: Trainer attempts to modify a `topicCompletions` record belonging to a batch with `status == 'Archived'`. Expected: `PERMISSION_DENIED`.
11. **Client Timestamp Forgery**: Client attempts to create an `activityLogs` entry with a forged past timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
12. **PII Blanket Read**: Non-admin authenticated user attempts to `get` another user's `/users/{otherUid}` or `/trainers/{otherTrainerId}` document. Expected: `PERMISSION_DENIED`.
