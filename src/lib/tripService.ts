import {
  createUserWithEmailAndPassword,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  computeEqualShares,
  getTripStatus,
  toMinorUnits,
} from '../../shared/currency.ts';
import { calculateFinancialSummary } from '../../shared/finance.ts';
import type {
  AIPlanData,
  ChatMessage,
  CoverTheme,
  CurrencyCode,
  DashboardData,
  Expense,
  ExpenseCategory,
  ItineraryCategory,
  ItineraryItem,
  ItineraryVibe,
  PublicUser,
  SettlementRecord,
  SplitMethod,
  TaskPriority,
  TaskStatus,
  TripDetail,
  TripMemberView,
  TripSummary,
  TripTask,
} from '../../shared/types.ts';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  storage,
} from './firebase.ts';

const AVATAR_PALETTE = [
  '#0F766E',
  '#0E7490',
  '#C2410C',
  '#57534E',
  '#15803D',
  '#B45309',
  '#334155',
];

const SYNTHETIC_EMAIL_DOMAIN = 'users.tripgenie.app';
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function generateId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

function generateInviteCode(): string {
  const bytes = new Uint8Array(7);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => INVITE_ALPHABET[b % INVITE_ALPHABET.length]).join('');
}

function clamp(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function pickCoverThemeFromDestination(dest: string): CoverTheme {
  const lower = dest.toLowerCase();
  if (/manali|himachal|ladakh|mountain|shimla|kashmir|alps/.test(lower)) return 'manali';
  if (/jaipur|udaipur|rajasthan|jodhpur|agra|palace|heritage/.test(lower)) return 'jaipur';
  if (/kerala|alleppey|munnar|backwater|bali|forest/.test(lower)) return 'kerala';
  return 'goa';
}

function usernameToSyntheticEmail(usernameLower: string): string {
  return `${usernameLower}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

function deriveSafeUsername(fbUser: FirebaseUser): string {
  const emailPrefix = fbUser.email?.split('@')[0] ?? fbUser.displayName ?? fbUser.uid;
  const cleaned = emailPrefix.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
  const suffix = fbUser.uid.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 5) || 'user';
  const base = cleaned.length >= 3 ? cleaned : `user_${suffix}`;
  return `${base.slice(0, 18)}_${suffix}`.slice(0, 24);
}

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return 'ANONYMOUS_DISABLED';
  }
  if (code === 'auth/email-already-in-use') {
    return 'That username is already registered. Please sign in or choose another username.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect username or password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

function mapPrivateDocToPublicUser(data: Record<string, unknown>): PublicUser {
  return {
    id: String(data.uid ?? ''),
    fullName: String(data.fullName ?? 'Traveler'),
    username: String(data.username ?? 'traveler'),
    bio: String(data.bio ?? ''),
    preferences: String(data.preferences ?? ''),
    avatarColor: String(data.avatarColor ?? '#0F766E'),
    profilePicture: String(data.profilePicture ?? '') || undefined,
    createdAt: toIsoString(data.createdAt),
  };
}

// ==================== AUTH & PROFILE ====================

export async function getOrCreateUserProfile(fbUser: FirebaseUser): Promise<PublicUser> {
  const userRef = doc(db, 'users', fbUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
  }

  if (snap.exists()) {
    return mapPrivateDocToPublicUser(snap.data() as Record<string, unknown>);
  }

  const baseName = clamp(fbUser.displayName || fbUser.email?.split('@')[0] || 'Traveler', 80);
  const fullName = baseName.length >= 2 ? baseName : 'Traveler';
  let candidate = deriveSafeUsername(fbUser);
  const claimSnap = await getDoc(doc(db, 'usernames', candidate)).catch(() => null);
  if (claimSnap && claimSnap.exists()) {
    candidate = `tg_${fbUser.uid.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 12)}_${Date.now().toString(36).slice(-4)}`.slice(0, 24);
  }
  const avatarColor = pickAvatarColor(candidate);
  const profilePicture = clamp(fbUser.photoURL ?? '', 500);
  const email = clamp(fbUser.email ?? usernameToSyntheticEmail(candidate), 254);

  const batch = writeBatch(db);
  batch.set(doc(db, 'usernames', candidate), {
    uid: fbUser.uid,
    usernameLowercase: candidate,
    createdAt: serverTimestamp(),
  });
  batch.set(userRef, {
    uid: fbUser.uid,
    fullName,
    username: candidate,
    usernameLowercase: candidate,
    email,
    bio: '',
    preferences: '',
    avatarColor,
    profilePicture,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'publicUsers', fbUser.uid), {
    uid: fbUser.uid,
    fullName,
    username: candidate,
    usernameLowercase: candidate,
    bio: '',
    preferences: '',
    avatarColor,
    profilePicture,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
  }

  return {
    id: fbUser.uid,
    fullName,
    username: candidate,
    bio: '',
    preferences: '',
    avatarColor,
    profilePicture: profilePicture || undefined,
    createdAt: new Date().toISOString(),
  };
}

export interface DemoPersona {
  key: string;
  fullName: string;
  usernamePrefix: string;
  bio: string;
  preferences: string;
  avatarColor: string;
}

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    key: 'aarav',
    fullName: 'Aarav Mehta',
    usernamePrefix: 'aarav_demo',
    bio: 'Weekend road trips, coastal sunsets, and local street food.',
    preferences: 'Happy to coordinate transport, routes, and splitting group bills.',
    avatarColor: '#0F766E',
  },
  {
    key: 'priya',
    fullName: 'Priya Nair',
    usernamePrefix: 'priya_demo',
    bio: 'Hidden gems, heritage walks, and independent coffee stops.',
    preferences: 'Enjoys picking restaurants, cafés, and day-by-day sightseeing.',
    avatarColor: '#C2410C',
  },
  {
    key: 'rohan',
    fullName: 'Rohan Kulkarni',
    usernamePrefix: 'rohan_demo',
    bio: 'Smart budgets, scenic train routes, and photography spots.',
    preferences: 'Great at finding affordable stays and keeping packing lists organized.',
    avatarColor: '#0E7490',
  },
];

let dummySignInInFlight = false;

export function isDummySignInInFlight(): boolean {
  return dummySignInInFlight;
}

export async function signInAsDummyUser(persona: {
  fullName: string;
  usernamePrefix?: string;
  bio?: string;
  preferences?: string;
  avatarColor?: string;
}): Promise<PublicUser> {
  const fullName = clamp(persona.fullName, 80);
  if (fullName.length < 2) {
    throw new Error('Please enter a name of at least 2 characters.');
  }

  dummySignInInFlight = true;
  try {
    let fbUser = auth.currentUser;
    if (!fbUser) {
      const cred = await signInAnonymously(auth);
      fbUser = cred.user;
    }

    await updateProfile(fbUser, { displayName: fullName }).catch(() => {});

    const userRef = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(userRef);

    const bio = clamp(persona.bio ?? 'Exploring trips with friends.', 240);
    const preferences = clamp(persona.preferences ?? '', 240);

    if (snap.exists()) {
      const existing = snap.data() as Record<string, unknown>;
      const batch = writeBatch(db);
      batch.update(userRef, {
        fullName,
        bio,
        preferences,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'publicUsers', fbUser.uid), {
        fullName,
        bio,
        preferences,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return {
        ...mapPrivateDocToPublicUser(existing),
        fullName,
        bio,
        preferences,
      };
    }

    const basePrefix = (persona.usernamePrefix ?? fullName)
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 16);
    const suffix = fbUser.uid.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 5) || 'demo';
    let candidate = `${basePrefix.length >= 3 ? basePrefix : `guest_${suffix}`}_${suffix}`.slice(0, 24);
    const claimSnap = await getDoc(doc(db, 'usernames', candidate)).catch(() => null);
    if (claimSnap && claimSnap.exists()) {
      candidate = `tg_${fbUser.uid.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 12)}_${Date.now().toString(36).slice(-4)}`.slice(0, 24);
    }

    const avatarColor = persona.avatarColor ?? pickAvatarColor(candidate);
    const email = `${candidate}@demo.tripgenie.app`;

    const batch = writeBatch(db);
    batch.set(doc(db, 'usernames', candidate), {
      uid: fbUser.uid,
      usernameLowercase: candidate,
      createdAt: serverTimestamp(),
    });
    batch.set(userRef, {
      uid: fbUser.uid,
      fullName,
      username: candidate,
      usernameLowercase: candidate,
      email,
      bio,
      preferences,
      avatarColor,
      profilePicture: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicUsers', fbUser.uid), {
      uid: fbUser.uid,
      fullName,
      username: candidate,
      usernameLowercase: candidate,
      bio,
      preferences,
      avatarColor,
      profilePicture: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
    }

    return {
      id: fbUser.uid,
      fullName,
      username: candidate,
      bio,
      preferences,
      avatarColor,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) throw err;
    throw new Error(mapAuthError(err));
  } finally {
    dummySignInInFlight = false;
  }
}

export async function signInWithGoogleAccount(): Promise<PublicUser> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return await getOrCreateUserProfile(cred.user);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) throw err;
    throw new Error(mapAuthError(err));
  }
}

export async function registerWithUsernamePassword(params: {
  fullName: string;
  username: string;
  password: string;
}): Promise<PublicUser> {
  const fullName = clamp(params.fullName, 80);
  const usernameLower = clamp(params.username, 24).toLowerCase();
  if (fullName.length < 2) throw new Error('Please enter your full name.');
  if (!/^[a-z0-9_]{3,24}$/.test(usernameLower)) {
    throw new Error('Username must be 3–24 characters using letters, numbers, or underscores.');
  }

  let fbUser: FirebaseUser;
  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      usernameToSyntheticEmail(usernameLower),
      params.password
    );
    fbUser = cred.user;
    await updateProfile(fbUser, { displayName: fullName }).catch(() => {});
  } catch (err) {
    throw new Error(mapAuthError(err));
  }

  const avatarColor = pickAvatarColor(usernameLower);
  const batch = writeBatch(db);
  batch.set(doc(db, 'usernames', usernameLower), {
    uid: fbUser.uid,
    usernameLowercase: usernameLower,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', fbUser.uid), {
    uid: fbUser.uid,
    fullName,
    username: usernameLower,
    usernameLowercase: usernameLower,
    email: usernameToSyntheticEmail(usernameLower),
    bio: '',
    preferences: '',
    avatarColor,
    profilePicture: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'publicUsers', fbUser.uid), {
    uid: fbUser.uid,
    fullName,
    username: usernameLower,
    usernameLowercase: usernameLower,
    bio: '',
    preferences: '',
    avatarColor,
    profilePicture: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
  }

  return {
    id: fbUser.uid,
    fullName,
    username: usernameLower,
    bio: '',
    preferences: '',
    avatarColor,
    createdAt: new Date().toISOString(),
  };
}

export async function loginWithUsernamePassword(
  username: string,
  password: string
): Promise<PublicUser> {
  const usernameLower = clamp(username, 24).toLowerCase();
  if (!usernameLower || !password) {
    throw new Error('Please enter both username and password.');
  }
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      usernameToSyntheticEmail(usernameLower),
      password
    );
    return await getOrCreateUserProfile(cred.user);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{')) throw err;
    throw new Error(mapAuthError(err));
  }
}

export async function logoutFirebaseUser(): Promise<void> {
  await signOut(auth);
}

export async function updateUserProfile(
  current: PublicUser,
  updates: { fullName: string; bio: string; preferences: string; profilePicture?: string }
): Promise<PublicUser> {
  const fullName = clamp(updates.fullName, 80);
  const bio = clamp(updates.bio, 240);
  const preferences = clamp(updates.preferences, 240);
  const profilePicture = clamp(updates.profilePicture ?? current.profilePicture ?? '', 500);

  if (fullName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', current.id), {
    fullName,
    bio,
    preferences,
    profilePicture,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicUsers', current.id), {
    fullName,
    bio,
    preferences,
    profilePicture,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${current.id}`);
  }

  return {
    ...current,
    fullName,
    bio,
    preferences,
    profilePicture: profilePicture || undefined,
  };
}

export async function uploadProfilePicture(userId: string, file: File): Promise<string> {
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Profile picture must be 5 MB or smaller.');
  }
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const storageRef = ref(storage, `users/${userId}/profile/avatar_${Date.now()}.${ext}`);
  try {
    await uploadBytes(storageRef, file, { contentType: file.type });
    return await getDownloadURL(storageRef);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'storage/unauthorized' || code === 'storage/bucket-not-found') {
      throw new Error(
        'Firebase Storage is not yet enabled on this project. Enable Storage in the Firebase Console and deploy storage.rules to upload profile photos.'
      );
    }
    throw new Error(err instanceof Error ? err.message : 'Unable to upload profile picture.');
  }
}

// ==================== MAPPERS ====================

function mapExpenseDoc(id: string, data: Record<string, unknown>): Expense {
  const rawShares = (data.customShares as Record<string, unknown> | undefined) ?? {};
  const shares = Object.entries(rawShares)
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .map(([userId, amountMinor]) => ({ userId, amountMinor: Math.round(amountMinor as number) }));

  return {
    id,
    tripId: String(data.tripId ?? ''),
    title: String(data.title ?? ''),
    amountMinor: Math.round(Number(data.amountInMinorUnits ?? 0)),
    paidByUserId: String(data.paidBy ?? ''),
    category: (data.category as ExpenseCategory) ?? 'Other',
    date: String(data.date ?? ''),
    splitMethod: (data.splitType as SplitMethod) ?? 'equal',
    shares,
    description: String(data.description ?? ''),
    createdByUserId: String(data.createdBy ?? ''),
    createdAt: toIsoString(data.createdAt),
    isDemo: Boolean(data.isDemo),
  };
}

function mapSettlementDoc(id: string, data: Record<string, unknown>): SettlementRecord {
  return {
    id,
    tripId: String(data.tripId ?? ''),
    fromUserId: String(data.fromUserId ?? ''),
    toUserId: String(data.toUserId ?? ''),
    amountMinor: Math.round(Number(data.amountInMinorUnits ?? 0)),
    status: data.status === 'confirmed' ? 'confirmed' : 'marked_paid',
    note: String(data.note ?? ''),
    createdAt: toIsoString(data.createdAt),
    confirmedAt: data.confirmedAt ? toIsoString(data.confirmedAt) : undefined,
  };
}

function mapTaskDoc(id: string, data: Record<string, unknown>): TripTask {
  const assignedRaw = String(data.assignedTo ?? '');
  return {
    id,
    tripId: String(data.tripId ?? ''),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    assignedToUserId: assignedRaw || null,
    dueDate: String(data.dueDate ?? ''),
    priority: (data.priority as TaskPriority) ?? 'Medium',
    status: (data.status as TaskStatus) ?? 'To Do',
    createdByUserId: String(data.createdBy ?? ''),
    createdAt: toIsoString(data.createdAt),
    isDemo: Boolean(data.isDemo),
  };
}

function mapItineraryDoc(id: string, data: Record<string, unknown>): ItineraryItem {
  return {
    id,
    tripId: String(data.tripId ?? ''),
    title: String(data.activityName ?? ''),
    location: String(data.location ?? ''),
    date: String(data.date ?? ''),
    time: String(data.time ?? '09:00'),
    description: String(data.description ?? ''),
    estimatedCostMinor: Math.round(Number(data.estimatedCostMinor ?? 0)),
    category: data.category as ItineraryCategory | undefined,
    vibe: data.vibe as ItineraryVibe | undefined,
    insiderTip: typeof data.insiderTip === 'string' && data.insiderTip ? data.insiderTip : undefined,
    createdByUserId: String(data.createdBy ?? ''),
    createdAt: toIsoString(data.createdAt),
    isDemo: Boolean(data.isDemo),
  };
}

function mapMemberDoc(data: Record<string, unknown>): TripMemberView {
  return {
    userId: String(data.userId ?? ''),
    fullName: String(data.fullName ?? 'Friend'),
    username: String(data.username ?? 'friend'),
    avatarColor: String(data.avatarColor ?? '#0F766E'),
    profilePicture: String(data.profilePicture ?? '') || undefined,
    preferences: String(data.preferences ?? ''),
    role: data.role === 'admin' ? 'admin' : 'member',
    joinedAt: toIsoString(data.joinedAt),
  };
}

// ==================== DASHBOARD & TRIPS ====================

export async function fetchDashboardData(userId: string): Promise<DashboardData> {
  let tripRefsSnap;
  try {
    tripRefsSnap = await getDocs(query(collection(db, 'users', userId, 'tripRefs'), limit(50)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/tripRefs`);
  }

  const tripIds = tripRefsSnap.docs.map((d) => d.id);
  const summaries: TripSummary[] = [];
  let upcomingTrips = 0;
  let activeTrips = 0;
  let pendingTasksCount = 0;
  let pendingPaymentsMinor = 0;
  let pendingPaymentsCount = 0;
  let pendingPaymentsCurrency: CurrencyCode = 'INR';
  const recentPendingPayments: DashboardData['recentPendingPayments'] = [];

  const results = await Promise.all(
    tripIds.map(async (tripId) => {
      try {
        const [tripSnap, membersSnap, expensesSnap, settlementsSnap, tasksSnap] = await Promise.all([
          getDoc(doc(db, 'trips', tripId)),
          getDocs(query(collection(db, 'trips', tripId, 'members'), limit(50))),
          getDocs(query(collection(db, 'trips', tripId, 'expenses'), limit(200))),
          getDocs(query(collection(db, 'trips', tripId, 'settlements'), limit(100))),
          getDocs(query(collection(db, 'trips', tripId, 'tasks'), limit(100))),
        ]);
        if (!tripSnap.exists()) return null;
        return {
          tripId,
          trip: tripSnap.data() as Record<string, unknown>,
          members: membersSnap.docs.map((d) => mapMemberDoc(d.data() as Record<string, unknown>)),
          expenses: expensesSnap.docs.map((d) => mapExpenseDoc(d.id, d.data() as Record<string, unknown>)),
          settlements: settlementsSnap.docs.map((d) => mapSettlementDoc(d.id, d.data() as Record<string, unknown>)),
          tasks: tasksSnap.docs.map((d) => mapTaskDoc(d.id, d.data() as Record<string, unknown>)),
        };
      } catch {
        return null;
      }
    })
  );

  for (const row of results) {
    if (!row) continue;
    const t = row.trip;
    const myMember = row.members.find((m) => m.userId === userId);
    if (!myMember) continue;

    const currency = (t.currency as CurrencyCode) ?? 'INR';
    const totalBudgetMinor = Math.round(Number(t.totalBudget ?? 0));
    const startDate = String(t.startDate ?? '');
    const endDate = String(t.endDate ?? '');
    const status = getTripStatus(startDate, endDate);
    const totalSpentMinor = row.expenses.reduce((sum, e) => sum + e.amountMinor, 0);
    const openTripTasks = row.tasks.filter((tk) => tk.status !== 'Completed').length;

    summaries.push({
      id: row.tripId,
      name: String(t.tripName ?? ''),
      destination: String(t.destination ?? ''),
      startingLocation: String(t.startingLocation ?? ''),
      startDate,
      endDate,
      totalBudgetMinor,
      totalSpentMinor,
      currency,
      description: String(t.description ?? ''),
      inviteCode: String(t.invitationCode ?? ''),
      coverTheme: (t.coverTheme as CoverTheme) ?? 'goa',
      creatorId: String(t.createdBy ?? ''),
      memberCount: row.members.length,
      role: myMember.role,
      status,
      pendingTasksCount: openTripTasks,
      isDemo: Boolean(t.isDemo),
    });

    if (status === 'upcoming') upcomingTrips++;
    if (status === 'active') activeTrips++;

    pendingTasksCount += row.tasks.filter(
      (tk) => tk.assignedToUserId === userId && tk.status !== 'Completed'
    ).length;

    const finance = calculateFinancialSummary(
      currency,
      totalBudgetMinor,
      row.members,
      row.expenses,
      row.settlements
    );

    for (const s of row.settlements) {
      if (s.status === 'marked_paid' && s.toUserId === userId) {
        const payer = row.members.find((m) => m.userId === s.fromUserId);
        pendingPaymentsCount++;
        recentPendingPayments.push({
          tripId: row.tripId,
          tripName: String(t.tripName ?? ''),
          currency,
          direction: 'confirm',
          otherName: payer?.fullName ?? 'Friend',
          amountMinor: s.amountMinor,
        });
      }
    }
    for (const sug of finance.suggestions) {
      if (sug.fromUserId === userId) {
        pendingPaymentsMinor += sug.amountMinor;
        pendingPaymentsCurrency = currency;
        pendingPaymentsCount++;
        recentPendingPayments.push({
          tripId: row.tripId,
          tripName: String(t.tripName ?? ''),
          currency,
          direction: 'owe',
          otherName: sug.toName,
          amountMinor: sug.amountMinor,
        });
      }
    }
  }

  summaries.sort((a, b) => a.startDate.localeCompare(b.startDate));

  return {
    upcomingTrips,
    activeTrips,
    totalTrips: summaries.length,
    pendingPaymentsMinor,
    pendingPaymentsCurrency,
    pendingPaymentsCount,
    pendingTasksCount,
    trips: summaries,
    recentPendingPayments: recentPendingPayments.slice(0, 5),
  };
}

export async function createTrip(
  user: PublicUser,
  params: {
    name: string;
    destination: string;
    startingLocation: string;
    startDate: string;
    endDate: string;
    totalBudget: string;
    currency: CurrencyCode;
    description: string;
    coverTheme?: CoverTheme;
  }
): Promise<string> {
  const tripName = clamp(params.name, 80);
  const destination = clamp(params.destination, 100);
  const startingLocation = clamp(params.startingLocation, 100);
  const description = clamp(params.description, 500);
  const budgetMinor = toMinorUnits(params.totalBudget);

  if (tripName.length < 2) throw new Error('Please enter a trip name.');
  if (destination.length < 2) throw new Error('Please enter a destination.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(params.endDate) || params.endDate < params.startDate) {
    throw new Error('Please select a valid date range.');
  }
  if (budgetMinor === null || budgetMinor <= 0) {
    throw new Error('Please enter a valid positive group budget.');
  }

  const tripId = generateId('trip');
  const inviteCode = generateInviteCode();
  const coverTheme = params.coverTheme ?? pickCoverThemeFromDestination(destination);
  const status = getTripStatus(params.startDate, params.endDate);

  const batch = writeBatch(db);
  batch.set(doc(db, 'trips', tripId), {
    tripId,
    tripName,
    destination,
    startingLocation,
    startDate: params.startDate,
    endDate: params.endDate,
    totalBudget: budgetMinor,
    currency: params.currency,
    description,
    invitationCode: inviteCode,
    coverTheme,
    createdBy: user.id,
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'inviteCodes', inviteCode), {
    code: inviteCode,
    tripId,
    createdBy: user.id,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'trips', tripId, 'members', user.id), {
    userId: user.id,
    tripId,
    role: 'admin',
    fullName: clamp(user.fullName, 80),
    username: clamp(user.username, 32),
    avatarColor: user.avatarColor,
    preferences: clamp(user.preferences, 240),
    profilePicture: clamp(user.profilePicture ?? '', 500),
    joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', user.id, 'tripRefs', tripId), {
    tripId,
    role: 'admin',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `trips/${tripId}`);
  }
  return tripId;
}

export async function joinTripByInviteCode(user: PublicUser, rawCode: string): Promise<string> {
  const code = clamp(rawCode, 16).toUpperCase();
  if (!/^[A-Z0-9]{4,16}$/.test(code)) {
    throw new Error('Please enter a valid invitation code.');
  }

  let codeSnap;
  try {
    codeSnap = await getDoc(doc(db, 'inviteCodes', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `inviteCodes/${code}`);
  }
  if (!codeSnap.exists()) {
    throw new Error('No trip found with that invitation code.');
  }

  const tripId = String((codeSnap.data() as Record<string, unknown>).tripId ?? '');
  if (!tripId) throw new Error('Invitation code is invalid.');

  const memberRef = doc(db, 'trips', tripId, 'members', user.id);
  const existingMember = await getDoc(memberRef).catch(() => null);
  if (existingMember && existingMember.exists()) {
    return tripId;
  }

  const batch = writeBatch(db);
  batch.set(memberRef, {
    userId: user.id,
    tripId,
    role: 'member',
    fullName: clamp(user.fullName, 80),
    username: clamp(user.username, 32),
    avatarColor: user.avatarColor,
    preferences: clamp(user.preferences, 240),
    profilePicture: clamp(user.profilePicture ?? '', 500),
    inviteCode: code,
    joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', user.id, 'tripRefs', tripId), {
    tripId,
    role: 'member',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `trips/${tripId}/members/${user.id}`);
  }

  return tripId;
}

export function subscribeTripDetail(
  tripId: string,
  currentUserId: string,
  onUpdate: (detail: TripDetail | null) => void,
  onError: (message: string) => void
): Unsubscribe {
  let tripData: Record<string, unknown> | null = null;
  let members: TripMemberView[] = [];
  let expenses: Expense[] = [];
  let settlements: SettlementRecord[] = [];
  let tasks: TripTask[] = [];
  let itinerary: ItineraryItem[] = [];
  let tripReady = false;
  let membersReady = false;

  const emit = () => {
    if (!tripReady || !membersReady) return;
    if (!tripData) {
      onUpdate(null);
      return;
    }
    const me = members.find((m) => m.userId === currentUserId);
    if (!me) {
      onError('You do not have access to this trip.');
      onUpdate(null);
      return;
    }
    const currency = (tripData.currency as CurrencyCode) ?? 'INR';
    const totalBudgetMinor = Math.round(Number(tripData.totalBudget ?? 0));
    const startDate = String(tripData.startDate ?? '');
    const endDate = String(tripData.endDate ?? '');

    const sortedMembers = [...members].sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return a.fullName.localeCompare(b.fullName);
    });
    const sortedExpenses = [...expenses].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    const sortedSettlements = [...settlements].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    const sortedTasks = [...tasks].sort((a, b) => {
      if (a.status === 'Completed' && b.status !== 'Completed') return 1;
      if (a.status !== 'Completed' && b.status === 'Completed') return -1;
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    });
    const sortedItinerary = [...itinerary].sort(
      (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)
    );

    onUpdate({
      id: tripId,
      name: String(tripData.tripName ?? ''),
      destination: String(tripData.destination ?? ''),
      startingLocation: String(tripData.startingLocation ?? ''),
      startDate,
      endDate,
      totalBudgetMinor,
      currency,
      description: String(tripData.description ?? ''),
      inviteCode: String(tripData.invitationCode ?? ''),
      coverTheme: (tripData.coverTheme as CoverTheme) ?? 'goa',
      creatorId: String(tripData.createdBy ?? ''),
      role: me.role,
      status: getTripStatus(startDate, endDate),
      createdAt: toIsoString(tripData.createdAt),
      isDemo: Boolean(tripData.isDemo),
      members: sortedMembers,
      expenses: sortedExpenses,
      settlements: sortedSettlements,
      tasks: sortedTasks,
      itinerary: sortedItinerary,
      finance: calculateFinancialSummary(
        currency,
        totalBudgetMinor,
        sortedMembers,
        sortedExpenses,
        sortedSettlements
      ),
    });
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'trips', tripId),
      (snap) => {
        tripReady = true;
        tripData = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
        emit();
      },
      (err) => {
        onError(err.message || 'Unable to load trip.');
        handleFirestoreError(err, OperationType.GET, `trips/${tripId}`);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'members'), limit(50)),
      (snap) => {
        membersReady = true;
        members = snap.docs.map((d) => mapMemberDoc(d.data() as Record<string, unknown>));
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `trips/${tripId}/members`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'expenses'), limit(200)),
      (snap) => {
        expenses = snap.docs.map((d) => mapExpenseDoc(d.id, d.data() as Record<string, unknown>));
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `trips/${tripId}/expenses`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'settlements'), limit(100)),
      (snap) => {
        settlements = snap.docs.map((d) => mapSettlementDoc(d.id, d.data() as Record<string, unknown>));
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `trips/${tripId}/settlements`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'tasks'), limit(100)),
      (snap) => {
        tasks = snap.docs.map((d) => mapTaskDoc(d.id, d.data() as Record<string, unknown>));
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `trips/${tripId}/tasks`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips', tripId, 'itinerary'), limit(200)),
      (snap) => {
        itinerary = snap.docs.map((d) => mapItineraryDoc(d.id, d.data() as Record<string, unknown>));
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `trips/${tripId}/itinerary`)
    )
  );

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export async function removeTripMember(tripId: string, targetUserId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'trips', tripId, 'members', targetUserId));
  batch.delete(doc(db, 'users', targetUserId, 'tripRefs', tripId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `trips/${tripId}/members/${targetUserId}`);
  }
}

export async function leaveTrip(tripId: string, userId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'trips', tripId, 'members', userId));
  batch.delete(doc(db, 'users', userId, 'tripRefs', tripId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `trips/${tripId}/members/${userId}`);
  }
}

// ==================== EXPENSES ====================

export async function addExpense(
  trip: TripDetail,
  currentUserId: string,
  params: {
    title: string;
    amount: string;
    paidByUserId: string;
    category: ExpenseCategory;
    date: string;
    description: string;
    splitMethod: SplitMethod;
    participantIds?: string[];
    customShares?: Array<{ userId: string; amount: string }>;
  }
): Promise<void> {
  const title = clamp(params.title, 100);
  const amountMinor = toMinorUnits(params.amount);
  if (title.length < 2) throw new Error('Please enter an expense title.');
  if (amountMinor === null || amountMinor <= 0) {
    throw new Error('Please enter a valid positive amount (up to 2 decimal places).');
  }

  let participants: string[] = [];
  const customSharesMap: Record<string, number> = {};

  if (params.splitMethod === 'equal') {
    participants = (params.participantIds ?? []).slice(0, 50);
    if (participants.length === 0) throw new Error('Select at least one person sharing this expense.');
    const computed = computeEqualShares(amountMinor, participants);
    for (const s of computed) {
      customSharesMap[s.userId] = s.amountMinor;
    }
  } else {
    let sum = 0;
    for (const entry of params.customShares ?? []) {
      const shareMinor = toMinorUnits(entry.amount || '0');
      if (shareMinor === null || shareMinor < 0) {
        throw new Error('Custom split amounts must be valid non-negative numbers.');
      }
      if (shareMinor > 0) {
        customSharesMap[entry.userId] = shareMinor;
        participants.push(entry.userId);
        sum += shareMinor;
      }
    }
    if (participants.length === 0 || sum !== amountMinor) {
      throw new Error('Custom split amounts must add up exactly to the total expense amount.');
    }
  }

  const expenseId = generateId('exp');
  try {
    await setDoc(doc(db, 'trips', trip.id, 'expenses', expenseId), {
      expenseId,
      tripId: trip.id,
      title,
      amountInMinorUnits: amountMinor,
      currency: trip.currency,
      paidBy: params.paidByUserId,
      category: params.category,
      date: params.date,
      description: clamp(params.description, 320),
      splitType: params.splitMethod,
      participants: participants.slice(0, 50),
      customShares: customSharesMap,
      createdBy: currentUserId,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/expenses/${expenseId}`);
  }
}

export async function deleteExpense(tripId: string, expenseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'trips', tripId, 'expenses', expenseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `trips/${tripId}/expenses/${expenseId}`);
  }
}

// ==================== SETTLEMENTS ====================

export async function markSettlementPaid(
  trip: TripDetail,
  fromUserId: string,
  toUserId: string,
  amountMinor: number,
  note: string
): Promise<void> {
  if (amountMinor <= 0) throw new Error('Invalid settlement amount.');
  const settlementId = generateId('set');
  try {
    await setDoc(doc(db, 'trips', trip.id, 'settlements', settlementId), {
      settlementId,
      tripId: trip.id,
      fromUserId,
      toUserId,
      amountInMinorUnits: Math.round(amountMinor),
      currency: trip.currency,
      status: 'marked_paid',
      note: clamp(note, 160),
      initiatedBy: fromUserId,
      createdAt: serverTimestamp(),
      paidAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trips/${trip.id}/settlements/${settlementId}`);
  }
}

export async function confirmSettlement(tripId: string, settlementId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'trips', tripId, 'settlements', settlementId), {
      status: 'confirmed',
      confirmedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trips/${tripId}/settlements/${settlementId}`);
  }
}

export async function cancelSettlement(tripId: string, settlementId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'trips', tripId, 'settlements', settlementId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `trips/${tripId}/settlements/${settlementId}`);
  }
}

// ==================== TASKS ====================

export async function createTask(
  tripId: string,
  currentUserId: string,
  params: {
    title: string;
    description: string;
    assignedToUserId: string;
    dueDate: string;
    priority: TaskPriority;
  }
): Promise<void> {
  const title = clamp(params.title, 100);
  if (title.length < 2) throw new Error('Please enter a task title.');
  const taskId = generateId('tsk');
  try {
    await setDoc(doc(db, 'trips', tripId, 'tasks', taskId), {
      taskId,
      tripId,
      title,
      description: clamp(params.description, 320),
      assignedTo: params.assignedToUserId || '',
      createdBy: currentUserId,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(params.dueDate) ? params.dueDate : '',
      priority: params.priority,
      status: 'To Do',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trips/${tripId}/tasks/${taskId}`);
  }
}

export async function updateTask(
  tripId: string,
  taskId: string,
  patch: Partial<{ status: TaskStatus; assignedToUserId: string | null }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.status !== undefined) payload.status = patch.status;
  if ('assignedToUserId' in patch) payload.assignedTo = patch.assignedToUserId ?? '';
  try {
    await updateDoc(doc(db, 'trips', tripId, 'tasks', taskId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trips/${tripId}/tasks/${taskId}`);
  }
}

export async function deleteTask(tripId: string, taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'trips', tripId, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `trips/${tripId}/tasks/${taskId}`);
  }
}

export async function applyAiTaskDistribution(
  tripId: string,
  assignments: Array<{ taskId: string; userId: string }>
): Promise<void> {
  const batch = writeBatch(db);
  for (const item of assignments) {
    batch.update(doc(db, 'trips', tripId, 'tasks', item.taskId), {
      assignedTo: item.userId,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trips/${tripId}/tasks`);
  }
}

// ==================== ITINERARY ====================

export async function addItineraryItem(
  tripId: string,
  currentUserId: string,
  params: {
    title: string;
    location: string;
    date: string;
    time: string;
    description: string;
    estimatedCost: string;
    category: ItineraryCategory;
    vibe: ItineraryVibe;
    insiderTip: string;
  }
): Promise<void> {
  const activityName = clamp(params.title, 100);
  if (activityName.length < 2) throw new Error('Please enter an activity name.');
  const estimatedCostMinor = params.estimatedCost ? toMinorUnits(params.estimatedCost) : 0;
  if (estimatedCostMinor === null || estimatedCostMinor < 0) {
    throw new Error('Estimated cost must be a valid non-negative amount.');
  }

  const itineraryId = generateId('itin');
  const payload: Record<string, unknown> = {
    itineraryId,
    tripId,
    activityName,
    location: clamp(params.location, 120),
    date: params.date,
    time: clamp(params.time || '09:00', 10),
    description: clamp(params.description, 320),
    estimatedCostMinor,
    category: params.category,
    vibe: params.vibe,
    createdBy: currentUserId,
    createdAt: serverTimestamp(),
  };
  const tip = clamp(params.insiderTip, 260);
  if (tip) payload.insiderTip = tip;

  try {
    await setDoc(doc(db, 'trips', tripId, 'itinerary', itineraryId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trips/${tripId}/itinerary/${itineraryId}`);
  }
}

export async function updateItineraryItem(
  tripId: string,
  itineraryId: string,
  params: {
    title: string;
    location: string;
    date: string;
    time: string;
    description: string;
    estimatedCost: string;
    category: ItineraryCategory;
    vibe: ItineraryVibe;
    insiderTip: string;
  }
): Promise<void> {
  const estimatedCostMinor = params.estimatedCost ? toMinorUnits(params.estimatedCost) : 0;
  if (estimatedCostMinor === null || estimatedCostMinor < 0) {
    throw new Error('Estimated cost must be a valid non-negative amount.');
  }
  const payload: Record<string, unknown> = {
    activityName: clamp(params.title, 100),
    location: clamp(params.location, 120),
    date: params.date,
    time: clamp(params.time || '09:00', 10),
    description: clamp(params.description, 320),
    estimatedCostMinor,
    category: params.category,
    vibe: params.vibe,
    insiderTip: clamp(params.insiderTip, 260),
  };
  try {
    await updateDoc(doc(db, 'trips', tripId, 'itinerary', itineraryId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trips/${tripId}/itinerary/${itineraryId}`);
  }
}

export async function deleteItineraryItem(tripId: string, itineraryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'trips', tripId, 'itinerary', itineraryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `trips/${tripId}/itinerary/${itineraryId}`);
  }
}

export async function importAiPlanToTrip(
  userId: string,
  tripId: string,
  tripStartDate: string,
  plan: AIPlanData
): Promise<number> {
  const baseDate = new Date(`${tripStartDate}T00:00:00`);
  const batch = writeBatch(db);
  let added = 0;

  for (const day of plan.itinerary) {
    const targetDate = new Date(baseDate);
    targetDate.setDate(targetDate.getDate() + Math.max(0, day.day - 1));
    const isoDate = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;
    for (const act of day.activities) {
      if (added >= 40) break;
      const itineraryId = generateId('itin');
      const totalEstMinor = Math.max(
        0,
        Math.round((Number(act.estimatedCostPerPerson) || 0) * plan.travellers * 100)
      );
      batch.set(doc(db, 'trips', tripId, 'itinerary', itineraryId), {
        itineraryId,
        tripId,
        activityName: clamp(act.title, 100),
        location: clamp(act.location, 120),
        date: isoDate,
        time: clamp(act.time || '10:00', 10),
        description: clamp(`${act.description} (Est. from AI plan)`, 320),
        estimatedCostMinor: totalEstMinor,
        createdBy: userId,
        createdAt: serverTimestamp(),
      });
      added++;
    }
  }

  batch.update(doc(db, 'users', userId, 'aiPlans', plan.id), { tripId });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `trips/${tripId}/itinerary`);
  }

  return added;
}

// ==================== AI PLANS & CHAT HISTORY ====================

export async function fetchAiPlans(userId: string): Promise<AIPlanData[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users', userId, 'aiPlans'), limit(30)));
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as AIPlanData),
          id: d.id,
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/aiPlans`);
  }
}

export async function saveAiPlan(userId: string, plan: Omit<AIPlanData, 'id' | 'userId' | 'createdAt'>): Promise<AIPlanData> {
  const id = generateId('plan');
  const docPayload: Record<string, unknown> = {
    id,
    userId,
    startingLocation: clamp(plan.startingLocation, 100),
    destination: clamp(plan.destination, 100),
    startDate: plan.startDate,
    endDate: plan.endDate,
    travellers: Math.min(30, Math.max(1, Math.round(plan.travellers))),
    totalBudget: Number(plan.totalBudget),
    currency: plan.currency,
    interests: clamp(plan.interests, 240),
    travelStyle: plan.travelStyle,
    summary: clamp(plan.summary, 1200),
    affordableSuggestions: plan.affordableSuggestions.slice(0, 20).map((s) => String(s).slice(0, 240)),
    transportationSuggestions: plan.transportationSuggestions.slice(0, 20).map((s) => String(s).slice(0, 240)),
    placesToVisit: plan.placesToVisit.slice(0, 30).map((s) => String(s).slice(0, 140)),
    foodHighlights: plan.foodHighlights.slice(0, 30).map((s) => String(s).slice(0, 140)),
    estimatedCosts: plan.estimatedCosts,
    itinerary: plan.itinerary.slice(0, 31),
    pricingNote: clamp(plan.pricingNote, 400),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'aiPlans', id), docPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${userId}/aiPlans/${id}`);
  }

  return {
    ...plan,
    id,
    userId,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteAiPlan(userId: string, planId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', userId, 'aiPlans', planId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}/aiPlans/${planId}`);
  }
}

export async function fetchChatHistory(userId: string): Promise<ChatMessage[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users', userId, 'chatHistory'), limit(100)));
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          userId: String(data.userId ?? userId),
          role: data.role === 'assistant' ? 'assistant' : 'user',
          content: String(data.content ?? ''),
          createdAt: toIsoString(data.createdAt),
        } satisfies ChatMessage;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userId}/chatHistory`);
  }
}

export async function saveChatPair(
  userId: string,
  userContent: string,
  assistantContent: string
): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage }> {
  const userMsgId = generateId('msg');
  const assistantMsgId = generateId('msg');
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', userId, 'chatHistory', userMsgId), {
    id: userMsgId,
    userId,
    role: 'user',
    content: clamp(userContent, 4000),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', userId, 'chatHistory', assistantMsgId), {
    id: assistantMsgId,
    userId,
    role: 'assistant',
    content: clamp(assistantContent, 4000),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/chatHistory`);
  }

  const now = new Date().toISOString();
  const next = new Date(Date.now() + 1).toISOString();
  return {
    userMessage: { id: userMsgId, userId, role: 'user', content: clamp(userContent, 4000), createdAt: now },
    assistantMessage: { id: assistantMsgId, userId, role: 'assistant', content: clamp(assistantContent, 4000), createdAt: next },
  };
}

export async function clearChatHistory(userId: string, messageIds: string[]): Promise<void> {
  if (messageIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of messageIds.slice(0, 100)) {
    batch.delete(doc(db, 'users', userId, 'chatHistory', id));
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}/chatHistory`);
  }
}

// ==================== PACKING CHECKLIST ====================

export type PackingCategory = 'Documents' | 'Apparel' | 'Essentials' | 'Tech';

export interface PackingItem {
  id: string;
  label: string;
  category: PackingCategory;
  checked: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const VALID_PACKING_CATEGORIES: PackingCategory[] = ['Documents', 'Apparel', 'Essentials', 'Tech'];

export function packingCollectionPath(scope: { type: 'trip'; tripId: string } | { type: 'user'; userId: string }): string {
  return scope.type === 'trip'
    ? `trips/${scope.tripId}/packingItems`
    : `users/${scope.userId}/packingItems`;
}

export function subscribePackingItems(
  scope: { type: 'trip'; tripId: string } | { type: 'user'; userId: string },
  onUpdate: (items: PackingItem[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const path = packingCollectionPath(scope);
  const colRef =
    scope.type === 'trip'
      ? collection(db, 'trips', scope.tripId, 'packingItems')
      : collection(db, 'users', scope.userId, 'packingItems');

  return onSnapshot(
    query(colRef, limit(100)),
    (snap) => {
      const mapped = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          const cat = String(data.category ?? 'Essentials') as PackingCategory;
          return {
            id: d.id,
            label: String(data.label ?? ''),
            category: VALID_PACKING_CATEGORIES.includes(cat) ? cat : 'Essentials',
            checked: Boolean(data.checked),
            createdBy: String(data.createdBy ?? ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          } satisfies PackingItem;
        })
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onUpdate(mapped);
    },
    (err) => {
      if (onError) onError(err.message || 'Unable to load packing checklist.');
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function addPackingItem(
  scope: { type: 'trip'; tripId: string } | { type: 'user'; userId: string },
  currentUserId: string,
  params: { label: string; category: PackingCategory }
): Promise<void> {
  const label = clamp(params.label, 90);
  if (!label) throw new Error('Please enter a checklist item.');
  const category = VALID_PACKING_CATEGORIES.includes(params.category) ? params.category : 'Essentials';
  const itemId = generateId('pack');
  const path = packingCollectionPath(scope);
  const refDoc =
    scope.type === 'trip'
      ? doc(db, 'trips', scope.tripId, 'packingItems', itemId)
      : doc(db, 'users', scope.userId, 'packingItems', itemId);

  try {
    await setDoc(refDoc, {
      itemId,
      label,
      category,
      checked: false,
      createdBy: currentUserId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${path}/${itemId}`);
  }
}

export async function togglePackingItem(
  scope: { type: 'trip'; tripId: string } | { type: 'user'; userId: string },
  itemId: string,
  checked: boolean
): Promise<void> {
  const path = packingCollectionPath(scope);
  const refDoc =
    scope.type === 'trip'
      ? doc(db, 'trips', scope.tripId, 'packingItems', itemId)
      : doc(db, 'users', scope.userId, 'packingItems', itemId);

  try {
    await updateDoc(refDoc, {
      checked,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${path}/${itemId}`);
  }
}

export async function deletePackingItem(
  scope: { type: 'trip'; tripId: string } | { type: 'user'; userId: string },
  itemId: string
): Promise<void> {
  const path = packingCollectionPath(scope);
  const refDoc =
    scope.type === 'trip'
      ? doc(db, 'trips', scope.tripId, 'packingItems', itemId)
      : doc(db, 'users', scope.userId, 'packingItems', itemId);

  try {
    await deleteDoc(refDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${itemId}`);
  }
}

export async function seedStarterPackingItems(
  scope: { type: 'trip'; tripId: string } | { type: 'user'; userId: string },
  currentUserId: string,
  defaults: Array<{ label: string; category: PackingCategory }>
): Promise<void> {
  const path = packingCollectionPath(scope);
  const batch = writeBatch(db);
  for (const item of defaults.slice(0, 10)) {
    const itemId = generateId('pack');
    const refDoc =
      scope.type === 'trip'
        ? doc(db, 'trips', scope.tripId, 'packingItems', itemId)
        : doc(db, 'users', scope.userId, 'packingItems', itemId);
    batch.set(refDoc, {
      itemId,
      label: clamp(item.label, 90),
      category: VALID_PACKING_CATEGORIES.includes(item.category) ? item.category : 'Essentials',
      checked: false,
      createdBy: currentUserId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function uncheckAllPackingItems(
  scope: { type: 'trip'; tripId: string } | { type: 'user'; userId: string },
  itemIds: string[]
): Promise<void> {
  if (itemIds.length === 0) return;
  const path = packingCollectionPath(scope);
  const batch = writeBatch(db);
  for (const itemId of itemIds.slice(0, 100)) {
    const refDoc =
      scope.type === 'trip'
        ? doc(db, 'trips', scope.tripId, 'packingItems', itemId)
        : doc(db, 'users', scope.userId, 'packingItems', itemId);
    batch.update(refDoc, {
      checked: false,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

