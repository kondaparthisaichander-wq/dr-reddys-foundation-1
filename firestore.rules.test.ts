/**
 * Firestore Security Rules Verification Matrix (Dirty Dozen Test Cases)
 * Designed to run against the Firebase Emulator Suite (@firebase/rules-unit-testing).
 * Each test case validates that unauthorized, malformed, or spoofed operations fail with PERMISSION_DENIED.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: 'unauthenticated' | 'unverified_admin' | 'trainer_a' | 'trainer_b' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation on /users/{uid}',
    actor: 'trainer_a',
    operation: 'create',
    path: 'users/trainer_a_uid',
    payload: {
      uid: 'trainer_a_uid',
      email: 'trainera@example.com',
      displayName: 'Trainer A',
      role: 'admin',
      trainerId: '',
      trainingCentreId: '',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unauthorized /admins write',
    actor: 'trainer_a',
    operation: 'create',
    path: 'admins/trainer_a_uid',
    payload: {
      uid: 'trainer_a_uid',
      email: 'trainera@example.com',
      grantedByUid: 'trainer_a_uid',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Spoof Attack',
    actor: 'unverified_admin',
    operation: 'list',
    path: 'trainers',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-Trainer Batch Get',
    actor: 'trainer_a',
    operation: 'get',
    path: 'batches/batch_owned_by_b',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-Trainer TopicCompletion Update',
    actor: 'trainer_a',
    operation: 'update',
    path: 'topicCompletions/batch_owned_by_b__topic_1',
    payload: { status: 'Completed', completionDate: '2026-12-01' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection on TopicCompletion Update',
    actor: 'trainer_a',
    operation: 'update',
    path: 'topicCompletions/batch_owned_by_a__topic_1',
    payload: { status: 'Completed', isGhostAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning (>128 chars or invalid chars)',
    actor: 'admin',
    operation: 'create',
    path: `topics/${'x'.repeat(200)}`,
    payload: { name: 'Poisoned Topic' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Non-Deterministic TopicCompletion Key (Duplicate Risk)',
    actor: 'admin',
    operation: 'create',
    path: 'topicCompletions/random_non_composite_id',
    payload: { id: 'random_non_composite_id', batchId: 'batch_1', topicId: 'topic_1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Orphaned TopicCompletion Referencing Non-Existent Batch',
    actor: 'admin',
    operation: 'create',
    path: 'topicCompletions/missing_batch__topic_1',
    payload: { id: 'missing_batch__topic_1', batchId: 'missing_batch', topicId: 'topic_1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Archived Batch TopicCompletion Mutation by Trainer',
    actor: 'trainer_a',
    operation: 'update',
    path: 'topicCompletions/archived_batch_a__topic_1',
    payload: { status: 'Not Started', completionDate: '' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client Timestamp Forgery on ActivityLog',
    actor: 'trainer_a',
    operation: 'create',
    path: 'activityLogs/log_forged',
    payload: { timestamp: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'PII Blanket Read on Another User Profile',
    actor: 'trainer_a',
    operation: 'get',
    path: 'users/trainer_b_uid',
    expectedResult: 'PERMISSION_DENIED',
  },
];
