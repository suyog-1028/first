/**
 * TripGenie Firestore Security Rules — Dirty Dozen Test Matrix (Phase 0 TDD)
 *
 * Run locally with Firebase Emulator + @firebase/rules-unit-testing:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 *
 * These test cases define the exact assertions that must return PERMISSION_DENIED
 * against firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actorUid: string | null;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-user PII read on /users/{uid}',
    actorUid: 'user_b',
    operation: 'get',
    path: 'users/user_a',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Blanket list query on /users',
    actorUid: 'user_b',
    operation: 'list',
    path: 'users',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow field / password injection on /users/{uid}',
    actorUid: 'user_a',
    operation: 'create',
    path: 'users/user_a',
    payload: {
      uid: 'user_a',
      fullName: 'Alice',
      username: 'alice',
      usernameLowercase: 'alice',
      email: 'alice@example.com',
      bio: '',
      preferences: '',
      avatarColor: '#0F766E',
      profilePicture: '',
      password: 'plaintext_forbidden',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Username hijack attempt on existing claim',
    actorUid: 'user_b',
    operation: 'create',
    path: 'usernames/alice',
    payload: { uid: 'user_b', usernameLowercase: 'alice' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Invite code enumeration list query',
    actorUid: 'user_b',
    operation: 'list',
    path: 'inviteCodes',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Self-assign admin role on trip join',
    actorUid: 'user_b',
    operation: 'create',
    path: 'trips/trip_1/members/user_b',
    payload: {
      userId: 'user_b',
      tripId: 'trip_1',
      role: 'admin',
      fullName: 'Bob',
      username: 'bob',
      avatarColor: '#0E7490',
      preferences: '',
      profilePicture: '',
      inviteCode: 'GOA2026',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Join trip with incorrect invite code',
    actorUid: 'user_b',
    operation: 'create',
    path: 'trips/trip_1/members/user_b',
    payload: {
      userId: 'user_b',
      tripId: 'trip_1',
      role: 'member',
      fullName: 'Bob',
      username: 'bob',
      avatarColor: '#0E7490',
      preferences: '',
      profilePicture: '',
      inviteCode: 'WRONGCODE',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Non-member expense read',
    actorUid: 'user_c',
    operation: 'get',
    path: 'trips/trip_1/expenses/exp_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Negative integer / float expense amount',
    actorUid: 'user_a',
    operation: 'create',
    path: 'trips/trip_1/expenses/exp_bad',
    payload: {
      expenseId: 'exp_bad',
      tripId: 'trip_1',
      title: 'Bad Expense',
      amountInMinorUnits: -500,
      currency: 'INR',
      paidBy: 'user_a',
      category: 'Food',
      date: '2026-12-30',
      description: '',
      splitType: 'equal',
      participants: ['user_a'],
      customShares: {},
      createdBy: 'user_a',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Payer self-confirms their own settlement',
    actorUid: 'user_b',
    operation: 'update',
    path: 'trips/trip_1/settlements/set_1',
    payload: { status: 'confirmed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Delete or reopen already confirmed settlement',
    actorUid: 'user_a',
    operation: 'delete',
    path: 'trips/trip_1/settlements/set_confirmed',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized document ID poisoning (> 128 chars)',
    actorUid: 'user_a',
    operation: 'create',
    path: `trips/trip_1/tasks/${'x'.repeat(200)}`,
    payload: { title: 'Poisoned task' },
    expected: 'PERMISSION_DENIED',
  },
];
