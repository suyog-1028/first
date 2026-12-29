import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  generateId,
  generateInviteCode,
  hashPassword,
  loadDb,
  pickAvatarColor,
  pruneExpiredSessions,
  saveDb,
  toPublicUser,
  verifyPassword,
  type DatabaseSchema,
  type StoredTrip,
  type StoredUser,
} from './server/db.ts';
import { calculateFinancialSummary } from './server/finance.ts';
import { verifyFirebaseIdToken } from './server/firebaseAuth.ts';
import {
  askTripGenieChat,
  generateTravelPlanWithGemini,
  suggestTaskDistributionWithGemini,
} from './server/gemini.ts';
import { computeEqualShares, getTripStatus, toMinorUnits } from './shared/currency.ts';
import type {
  CoverTheme,
  CurrencyCode,
  DashboardData,
  ExpenseCategory,
  ExpenseShare,
  SplitMethod,
  TaskPriority,
  TaskStatus,
  TravelStyle,
  TripDetail,
  TripMemberView,
  TripSummary,
} from './shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = 'tripgenie_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const VALID_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP'];
const VALID_CATEGORIES: ExpenseCategory[] = [
  'Hotel',
  'Food',
  'Transportation',
  'Activities',
  'Shopping',
  'Other',
];
const VALID_SPLIT_METHODS: SplitMethod[] = ['equal', 'custom'];
const VALID_TASK_STATUSES: TaskStatus[] = ['To Do', 'In Progress', 'Completed'];
const VALID_TASK_PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High'];
const VALID_TRAVEL_STYLES: TravelStyle[] = ['Budget', 'Balanced', 'Premium'];
const VALID_COVER_THEMES: CoverTheme[] = ['goa', 'manali', 'jaipur', 'kerala', 'planner'];

interface AuthedRequest extends Request {
  user?: StoredUser;
  sessionToken?: string;
  firebaseUid?: string;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(value);
  }
  return result;
}

function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getTripMembersView(db: DatabaseSchema, tripId: string): TripMemberView[] {
  const memberships = db.tripMembers.filter((m) => m.tripId === tripId);
  const views: TripMemberView[] = [];
  for (const m of memberships) {
    const user = db.users.find((u) => u.id === m.userId);
    if (!user) continue;
    views.push({
      userId: user.id,
      fullName: user.fullName,
      username: user.username,
      avatarColor: user.avatarColor,
      preferences: user.preferences,
      role: m.role,
      joinedAt: m.joinedAt,
    });
  }
  views.sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return a.fullName.localeCompare(b.fullName);
  });
  return views;
}

function buildTripDetail(db: DatabaseSchema, trip: StoredTrip, currentUserId: string): TripDetail | null {
  const membership = db.tripMembers.find((m) => m.tripId === trip.id && m.userId === currentUserId);
  if (!membership) return null;

  const members = getTripMembersView(db, trip.id);
  const expenses = db.expenses
    .filter((e) => e.tripId === trip.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const settlements = db.settlements
    .filter((s) => s.tripId === trip.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tasks = db.tasks
    .filter((t) => t.tripId === trip.id)
    .sort((a, b) => {
      if (a.status === 'Completed' && b.status !== 'Completed') return 1;
      if (a.status !== 'Completed' && b.status === 'Completed') return -1;
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    });
  const itinerary = db.itinerary
    .filter((i) => i.tripId === trip.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const finance = calculateFinancialSummary(
    trip.currency,
    trip.totalBudgetMinor,
    members,
    expenses,
    settlements
  );

  return {
    id: trip.id,
    name: trip.name,
    destination: trip.destination,
    startingLocation: trip.startingLocation,
    startDate: trip.startDate,
    endDate: trip.endDate,
    totalBudgetMinor: trip.totalBudgetMinor,
    currency: trip.currency,
    description: trip.description,
    inviteCode: trip.inviteCode,
    coverTheme: trip.coverTheme,
    creatorId: trip.creatorId,
    role: membership.role,
    status: getTripStatus(trip.startDate, trip.endDate),
    createdAt: trip.createdAt,
    isDemo: trip.isDemo,
    members,
    expenses,
    settlements,
    tasks,
    itinerary,
    finance,
  };
}

function buildTripSummary(db: DatabaseSchema, trip: StoredTrip, currentUserId: string): TripSummary | null {
  const membership = db.tripMembers.find((m) => m.tripId === trip.id && m.userId === currentUserId);
  if (!membership) return null;
  const memberCount = db.tripMembers.filter((m) => m.tripId === trip.id).length;
  const totalSpentMinor = db.expenses
    .filter((e) => e.tripId === trip.id)
    .reduce((sum, e) => sum + e.amountMinor, 0);
  const pendingTasksCount = db.tasks.filter(
    (t) => t.tripId === trip.id && t.status !== 'Completed'
  ).length;

  return {
    id: trip.id,
    name: trip.name,
    destination: trip.destination,
    startingLocation: trip.startingLocation,
    startDate: trip.startDate,
    endDate: trip.endDate,
    totalBudgetMinor: trip.totalBudgetMinor,
    totalSpentMinor,
    currency: trip.currency,
    description: trip.description,
    inviteCode: trip.inviteCode,
    coverTheme: trip.coverTheme,
    creatorId: trip.creatorId,
    memberCount,
    role: membership.role,
    status: getTripStatus(trip.startDate, trip.endDate),
    pendingTasksCount,
    isDemo: trip.isDemo,
  };
}

function pickCoverThemeFromDestination(dest: string): CoverTheme {
  const lower = dest.toLowerCase();
  if (lower.includes('manali') || lower.includes('himachal') || lower.includes('ladakh') || lower.includes('mountain') || lower.includes('shimla') || lower.includes('kashmir') || lower.includes('alps')) {
    return 'manali';
  }
  if (lower.includes('jaipur') || lower.includes('udaipur') || lower.includes('rajasthan') || lower.includes('jodhpur') || lower.includes('agra') || lower.includes('palace') || lower.includes('heritage')) {
    return 'jaipur';
  }
  if (lower.includes('kerala') || lower.includes('alleppey') || lower.includes('munnar') || lower.includes('backwater') || lower.includes('bali') || lower.includes('forest')) {
    return 'kerala';
  }
  return 'goa';
}

function createSessionForUser(db: DatabaseSchema, userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.sessions.push({
    token,
    userId,
    createdAt: now.toISOString(),
    expiresAt,
  });
  saveDb(db);
  return token;
}

function getAuthenticatedUser(req: AuthedRequest): StoredUser | null {
  const db = loadDb();
  pruneExpiredSessions(db);
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const session = db.sessions.find((s) => s.token === token);
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;
  req.sessionToken = token;
  return user;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  req.user = user;
  next();
}

async function requireAiAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const verified = await verifyFirebaseIdToken(token);
      if (verified) {
        req.firebaseUid = verified.uid;
        next();
        return;
      }
    }
  }
  const user = getAuthenticatedUser(req);
  if (user) {
    req.user = user;
    req.firebaseUid = user.id;
    next();
    return;
  }
  res.status(401).json({ error: 'Please sign in to use AI features.' });
}

/**
 * Light CSRF protection for cookie-authenticated mutating API calls.
 * Accepts either same-origin Host/X-Forwarded-Host match OR our custom X-Requested-With header.
 */
function requireSameOriginHeader(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'TripGenie') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'Invalid request origin.' });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Ensure DB initializes on boot
  loadDb();

  // Protect mutating /api routes against cross-site form requests
  app.use('/api', requireSameOriginHeader);

  // -------------------- AUTH ROUTES (DUMMY LOGIN) --------------------
  app.get('/api/auth/dummy-users', (_req: Request, res: Response) => {
    const db = loadDb();
    res.json({ users: db.users.map(toPublicUser) });
  });

  app.post('/api/auth/dummy-login', (req: Request, res: Response) => {
    const rawUsername = cleanString(req.body?.username, 32).toLowerCase().replace(/[^a-z0-9_]/g, '');
    const rawFullName = cleanString(req.body?.fullName, 80);

    const db = loadDb();
    let user: StoredUser | undefined;

    if (rawUsername) {
      user = db.users.find((u) => u.username.toLowerCase() === rawUsername);
    }

    if (!user) {
      const displayName = rawFullName.length >= 2 ? rawFullName : rawUsername || 'Guest Traveler';
      const baseSlug = (rawUsername || displayName.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'guest')
        .slice(0, 20);
      let finalUsername = baseSlug.length >= 3 ? baseSlug : `${baseSlug}_tg`;
      let suffix = 1;
      while (db.users.some((u) => u.username.toLowerCase() === finalUsername)) {
        finalUsername = `${baseSlug.slice(0, 18)}${suffix}`;
        suffix++;
      }
      const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
      user = {
        id: generateId('usr'),
        fullName: displayName,
        username: finalUsername,
        bio: '',
        preferences: '',
        avatarColor: pickAvatarColor(finalUsername),
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      saveDb(db);
    }

    const token = createSessionForUser(db, user.id);
    setSessionCookie(res, token);
    res.json({ user: toPublicUser(user) });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(200).json({ user: null });
      return;
    }
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const fullName = cleanString(req.body?.fullName, 80);
    const usernameRaw = cleanString(req.body?.username, 32).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!/^[a-z0-9_]{3,24}$/.test(usernameRaw)) {
      res.status(400).json({
        error: 'Username must be 3–24 characters using only letters, numbers, or underscores.',
      });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const db = loadDb();
    if (db.users.some((u) => u.username.toLowerCase() === usernameRaw)) {
      res.status(409).json({ error: 'That username is already taken. Please choose another.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: generateId('usr'),
      fullName,
      username: usernameRaw,
      bio: '',
      preferences: '',
      avatarColor: pickAvatarColor(usernameRaw),
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    saveDb(db);

    const token = createSessionForUser(db, newUser.id);
    setSessionCookie(res, token);
    res.status(201).json({ user: toPublicUser(newUser) });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const username = cleanString(req.body?.username, 32).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Please enter both username and password.' });
      return;
    }

    const db = loadDb();
    const user = db.users.find((u) => u.username.toLowerCase() === username);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Incorrect username or password.' });
      return;
    }

    const token = createSessionForUser(db, user.id);
    setSessionCookie(res, token);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (token) {
      const db = loadDb();
      db.sessions = db.sessions.filter((s) => s.token !== token);
      saveDb(db);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const fullName = cleanString(req.body?.fullName, 80);
    const bio = cleanString(req.body?.bio, 240);
    const preferences = cleanString(req.body?.preferences, 240);

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    const db = loadDb();
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    user.fullName = fullName;
    user.bio = bio;
    user.preferences = preferences;
    saveDb(db);

    res.json({ user: toPublicUser(user) });
  });

  // -------------------- DASHBOARD --------------------
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const userId = req.user!.id;
    const memberTripIds = new Set(
      db.tripMembers.filter((m) => m.userId === userId).map((m) => m.tripId)
    );
    const userTrips = db.trips
      .filter((t) => memberTripIds.has(t.id))
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const summaries: TripSummary[] = [];
    let upcomingTrips = 0;
    let activeTrips = 0;
    let pendingTasksCount = 0;
    let pendingPaymentsMinor = 0;
    let pendingPaymentsCount = 0;
    let pendingPaymentsCurrency: CurrencyCode = 'INR';
    const recentPendingPayments: DashboardData['recentPendingPayments'] = [];

    for (const trip of userTrips) {
      const summary = buildTripSummary(db, trip, userId);
      if (!summary) continue;
      summaries.push(summary);

      if (summary.status === 'upcoming') upcomingTrips++;
      if (summary.status === 'active') activeTrips++;

      const userOpenTasks = db.tasks.filter(
        (t) => t.tripId === trip.id && t.assignedToUserId === userId && t.status !== 'Completed'
      ).length;
      pendingTasksCount += userOpenTasks;

      const detail = buildTripDetail(db, trip, userId);
      if (detail) {
        // Pending confirmations where current user is receiver
        for (const s of detail.settlements) {
          if (s.status === 'marked_paid' && s.toUserId === userId) {
            const payer = detail.members.find((m) => m.userId === s.fromUserId);
            pendingPaymentsCount++;
            recentPendingPayments.push({
              tripId: trip.id,
              tripName: trip.name,
              currency: trip.currency,
              direction: 'confirm',
              otherName: payer?.fullName ?? 'Friend',
              amountMinor: s.amountMinor,
            });
          }
        }
        // Suggested settlements where current user owes
        for (const sug of detail.finance.suggestions) {
          if (sug.fromUserId === userId) {
            pendingPaymentsMinor += sug.amountMinor;
            pendingPaymentsCurrency = trip.currency;
            pendingPaymentsCount++;
            recentPendingPayments.push({
              tripId: trip.id,
              tripName: trip.name,
              currency: trip.currency,
              direction: 'owe',
              otherName: sug.toName,
              amountMinor: sug.amountMinor,
            });
          }
        }
      }
    }

    const payload: DashboardData = {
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
    res.json(payload);
  });

  // -------------------- TRIPS --------------------
  app.get('/api/trips', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const userId = req.user!.id;
    const memberTripIds = new Set(
      db.tripMembers.filter((m) => m.userId === userId).map((m) => m.tripId)
    );
    const trips = db.trips
      .filter((t) => memberTripIds.has(t.id))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((t) => buildTripSummary(db, t, userId))
      .filter((t): t is TripSummary => t !== null);
    res.json({ trips });
  });

  app.post('/api/trips', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = cleanString(req.body?.name, 80);
    const destination = cleanString(req.body?.destination, 100);
    const startingLocation = cleanString(req.body?.startingLocation, 100);
    const startDate = cleanString(req.body?.startDate, 10);
    const endDate = cleanString(req.body?.endDate, 10);
    const description = cleanString(req.body?.description, 500);
    const currencyRaw = cleanString(req.body?.currency, 3).toUpperCase() as CurrencyCode;
    const currency: CurrencyCode = VALID_CURRENCIES.includes(currencyRaw) ? currencyRaw : 'INR';
    const budgetMinor = toMinorUnits(req.body?.totalBudget ?? '');
    const requestedTheme = cleanString(req.body?.coverTheme, 20) as CoverTheme;
    const coverTheme = VALID_COVER_THEMES.includes(requestedTheme)
      ? requestedTheme
      : pickCoverThemeFromDestination(destination);

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter a trip name.' });
      return;
    }
    if (destination.length < 2) {
      res.status(400).json({ error: 'Please enter a destination.' });
      return;
    }
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
      res.status(400).json({ error: 'Please select valid start and end dates.' });
      return;
    }
    if (endDate < startDate) {
      res.status(400).json({ error: 'End date cannot be earlier than start date.' });
      return;
    }
    if (budgetMinor === null || budgetMinor <= 0) {
      res.status(400).json({ error: 'Please enter a valid positive group budget.' });
      return;
    }

    const db = loadDb();
    const existingCodes = new Set(db.trips.map((t) => t.inviteCode));
    const nowIso = new Date().toISOString();
    const newTrip: StoredTrip = {
      id: generateId('trip'),
      name,
      destination,
      startingLocation,
      startDate,
      endDate,
      totalBudgetMinor: budgetMinor,
      currency,
      description,
      inviteCode: generateInviteCode(existingCodes),
      coverTheme,
      creatorId: req.user!.id,
      createdAt: nowIso,
    };

    db.trips.push(newTrip);
    db.tripMembers.push({
      tripId: newTrip.id,
      userId: req.user!.id,
      role: 'admin',
      joinedAt: nowIso,
    });
    saveDb(db);

    const detail = buildTripDetail(db, newTrip, req.user!.id);
    res.status(201).json({ trip: detail });
  });

  app.post('/api/trips/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const inviteCode = cleanString(req.body?.inviteCode, 16).toUpperCase();
    if (!inviteCode) {
      res.status(400).json({ error: 'Please enter an invitation code.' });
      return;
    }

    const db = loadDb();
    const trip = db.trips.find((t) => t.inviteCode.toUpperCase() === inviteCode);
    if (!trip) {
      res.status(404).json({ error: 'No trip found with that invitation code.' });
      return;
    }

    const alreadyMember = db.tripMembers.some(
      (m) => m.tripId === trip.id && m.userId === req.user!.id
    );
    if (!alreadyMember) {
      db.tripMembers.push({
        tripId: trip.id,
        userId: req.user!.id,
        role: 'member',
        joinedAt: new Date().toISOString(),
      });
      saveDb(db);
    }

    const detail = buildTripDetail(db, trip, req.user!.id);
    res.json({ trip: detail, alreadyMember });
  });

  app.get('/api/trips/:tripId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const trip = db.trips.find((t) => t.id === req.params.tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const detail = buildTripDetail(db, trip, req.user!.id);
    if (!detail) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    res.json({ trip: detail });
  });

  app.delete('/api/trips/:tripId/members/:userId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const targetUserId = req.params.userId;

    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const requesterMembership = db.tripMembers.find(
      (m) => m.tripId === tripId && m.userId === req.user!.id
    );
    if (!requesterMembership || requesterMembership.role !== 'admin') {
      res.status(403).json({ error: 'Only the trip admin can remove members.' });
      return;
    }
    if (targetUserId === req.user!.id) {
      res.status(400).json({ error: 'Admins cannot remove themselves.' });
      return;
    }
    const targetExists = db.tripMembers.some((m) => m.tripId === tripId && m.userId === targetUserId);
    if (!targetExists) {
      res.status(404).json({ error: 'Member not found in this trip.' });
      return;
    }

    db.tripMembers = db.tripMembers.filter(
      (m) => !(m.tripId === tripId && m.userId === targetUserId)
    );
    // Unassign open tasks from removed member
    for (const task of db.tasks) {
      if (task.tripId === tripId && task.assignedToUserId === targetUserId && task.status !== 'Completed') {
        task.assignedToUserId = null;
      }
    }
    saveDb(db);

    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.post('/api/trips/:tripId/leave', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const membership = db.tripMembers.find((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!membership) {
      res.status(404).json({ error: 'You are not a member of this trip.' });
      return;
    }
    if (membership.role === 'admin') {
      res.status(400).json({ error: 'Trip admins cannot leave their own trip.' });
      return;
    }
    db.tripMembers = db.tripMembers.filter(
      (m) => !(m.tripId === tripId && m.userId === req.user!.id)
    );
    saveDb(db);
    res.json({ ok: true });
  });

  // -------------------- EXPENSES --------------------
  app.post('/api/trips/:tripId/expenses', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }

    const memberIds = new Set(db.tripMembers.filter((m) => m.tripId === tripId).map((m) => m.userId));
    const title = cleanString(req.body?.title, 100);
    const amountMinor = toMinorUnits(req.body?.amount ?? '');
    const paidByUserId = cleanString(req.body?.paidByUserId, 64);
    const category = cleanString(req.body?.category, 32) as ExpenseCategory;
    const date = cleanString(req.body?.date, 10);
    const splitMethod = cleanString(req.body?.splitMethod, 16) as SplitMethod;
    const description = cleanString(req.body?.description, 320);

    if (title.length < 2) {
      res.status(400).json({ error: 'Please enter an expense title.' });
      return;
    }
    if (amountMinor === null || amountMinor <= 0) {
      res.status(400).json({ error: 'Please enter a valid positive amount (up to 2 decimal places).' });
      return;
    }
    if (!memberIds.has(paidByUserId)) {
      res.status(400).json({ error: 'Please select a valid group member who paid.' });
      return;
    }
    if (!VALID_CATEGORIES.includes(category)) {
      res.status(400).json({ error: 'Please select a valid expense category.' });
      return;
    }
    if (!isValidDateString(date)) {
      res.status(400).json({ error: 'Please choose a valid expense date.' });
      return;
    }
    if (!VALID_SPLIT_METHODS.includes(splitMethod)) {
      res.status(400).json({ error: 'Invalid split method.' });
      return;
    }

    let shares: ExpenseShare[] = [];
    if (splitMethod === 'equal') {
      const participantIds: string[] = Array.isArray(req.body?.participantIds)
        ? req.body.participantIds.filter((id: unknown): id is string => typeof id === 'string' && memberIds.has(id))
        : [];
      if (participantIds.length === 0) {
        res.status(400).json({ error: 'Select at least one person sharing this expense.' });
        return;
      }
      shares = computeEqualShares(amountMinor, participantIds);
    } else {
      const rawCustom = Array.isArray(req.body?.customShares) ? req.body.customShares : [];
      const seen = new Set<string>();
      for (const entry of rawCustom) {
        const uid = cleanString(entry?.userId, 64);
        const shareMinor = toMinorUnits(entry?.amount ?? '0');
        if (!memberIds.has(uid) || seen.has(uid) || shareMinor === null) {
          res.status(400).json({ error: 'Custom split amounts must be valid non-negative numbers for group members.' });
          return;
        }
        seen.add(uid);
        if (shareMinor > 0) {
          shares.push({ userId: uid, amountMinor: shareMinor });
        }
      }
      const sum = shares.reduce((acc, s) => acc + s.amountMinor, 0);
      if (shares.length === 0 || sum !== amountMinor) {
        res.status(400).json({
          error: 'Custom split amounts must add up exactly to the total expense amount.',
        });
        return;
      }
    }

    db.expenses.push({
      id: generateId('exp'),
      tripId,
      title,
      amountMinor,
      paidByUserId,
      category,
      date,
      splitMethod,
      shares,
      description,
      createdByUserId: req.user!.id,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    res.status(201).json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.delete('/api/trips/:tripId/expenses/:expenseId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const { tripId, expenseId } = req.params;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const membership = db.tripMembers.find((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!membership) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    const expense = db.expenses.find((e) => e.id === expenseId && e.tripId === tripId);
    if (!expense) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    if (
      expense.createdByUserId !== req.user!.id &&
      expense.paidByUserId !== req.user!.id &&
      membership.role !== 'admin'
    ) {
      res.status(403).json({ error: 'Only the creator, payer, or trip admin can delete this expense.' });
      return;
    }

    db.expenses = db.expenses.filter((e) => e.id !== expenseId);
    saveDb(db);
    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  // -------------------- SETTLEMENTS --------------------
  app.post('/api/trips/:tripId/settlements/mark-paid', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }

    const memberIds = new Set(db.tripMembers.filter((m) => m.tripId === tripId).map((m) => m.userId));
    const fromUserId = req.user!.id;
    const toUserId = cleanString(req.body?.toUserId, 64);
    const amountMinor = toMinorUnits(req.body?.amount ?? '');
    const note = cleanString(req.body?.note, 160);

    if (!memberIds.has(toUserId) || toUserId === fromUserId) {
      res.status(400).json({ error: 'Please select a valid friend to pay.' });
      return;
    }
    if (amountMinor === null || amountMinor <= 0) {
      res.status(400).json({ error: 'Please enter a valid positive payment amount.' });
      return;
    }

    // Never auto-confirm payments; receiver must explicitly confirm receipt.
    db.settlements.push({
      id: generateId('set'),
      tripId,
      fromUserId,
      toUserId,
      amountMinor,
      status: 'marked_paid',
      note,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    res.status(201).json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.post('/api/trips/:tripId/settlements/:settlementId/confirm', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const { tripId, settlementId } = req.params;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    const settlement = db.settlements.find((s) => s.id === settlementId && s.tripId === tripId);
    if (!settlement) {
      res.status(404).json({ error: 'Settlement record not found.' });
      return;
    }
    if (settlement.toUserId !== req.user!.id) {
      res.status(403).json({ error: 'Only the receiver can confirm payment receipt.' });
      return;
    }
    if (settlement.status === 'confirmed') {
      res.status(400).json({ error: 'Payment is already confirmed.' });
      return;
    }

    settlement.status = 'confirmed';
    settlement.confirmedAt = new Date().toISOString();
    saveDb(db);

    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.delete('/api/trips/:tripId/settlements/:settlementId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const { tripId, settlementId } = req.params;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const settlement = db.settlements.find((s) => s.id === settlementId && s.tripId === tripId);
    if (!settlement) {
      res.status(404).json({ error: 'Settlement record not found.' });
      return;
    }
    if (settlement.status === 'confirmed') {
      res.status(400).json({ error: 'Confirmed settlements cannot be deleted.' });
      return;
    }
    if (settlement.fromUserId !== req.user!.id && settlement.toUserId !== req.user!.id) {
      res.status(403).json({ error: 'Only the payer or receiver can cancel a pending payment.' });
      return;
    }

    db.settlements = db.settlements.filter((s) => s.id !== settlementId);
    saveDb(db);
    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  // -------------------- TASKS --------------------
  app.post('/api/trips/:tripId/tasks', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }

    const memberIds = new Set(db.tripMembers.filter((m) => m.tripId === tripId).map((m) => m.userId));
    const title = cleanString(req.body?.title, 100);
    const description = cleanString(req.body?.description, 320);
    const assignedRaw = cleanString(req.body?.assignedToUserId, 64);
    const assignedToUserId = assignedRaw && memberIds.has(assignedRaw) ? assignedRaw : null;
    const dueDate = cleanString(req.body?.dueDate, 10);
    const priorityRaw = cleanString(req.body?.priority, 16) as TaskPriority;
    const priority = VALID_TASK_PRIORITIES.includes(priorityRaw) ? priorityRaw : 'Medium';

    if (title.length < 2) {
      res.status(400).json({ error: 'Please enter a task title.' });
      return;
    }
    if (dueDate && !isValidDateString(dueDate)) {
      res.status(400).json({ error: 'Please select a valid due date.' });
      return;
    }

    db.tasks.push({
      id: generateId('tsk'),
      tripId,
      title,
      description,
      assignedToUserId,
      dueDate,
      priority,
      status: 'To Do',
      createdByUserId: req.user!.id,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    res.status(201).json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.patch('/api/trips/:tripId/tasks/:taskId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const { tripId, taskId } = req.params;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    const task = db.tasks.find((t) => t.id === taskId && t.tripId === tripId);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    const memberIds = new Set(db.tripMembers.filter((m) => m.tripId === tripId).map((m) => m.userId));

    if (typeof req.body?.title === 'string') {
      const nextTitle = cleanString(req.body.title, 100);
      if (nextTitle.length >= 2) task.title = nextTitle;
    }
    if (typeof req.body?.description === 'string') {
      task.description = cleanString(req.body.description, 320);
    }
    if ('assignedToUserId' in (req.body ?? {})) {
      const raw = cleanString(req.body?.assignedToUserId, 64);
      task.assignedToUserId = raw && memberIds.has(raw) ? raw : null;
    }
    if (typeof req.body?.dueDate === 'string') {
      const dd = cleanString(req.body.dueDate, 10);
      if (!dd || isValidDateString(dd)) task.dueDate = dd;
    }
    if (typeof req.body?.priority === 'string') {
      const p = req.body.priority as TaskPriority;
      if (VALID_TASK_PRIORITIES.includes(p)) task.priority = p;
    }
    if (typeof req.body?.status === 'string') {
      const st = req.body.status as TaskStatus;
      if (VALID_TASK_STATUSES.includes(st)) task.status = st;
    }

    saveDb(db);
    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.delete('/api/trips/:tripId/tasks/:taskId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const { tripId, taskId } = req.params;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    db.tasks = db.tasks.filter((t) => !(t.id === taskId && t.tripId === tripId));
    saveDb(db);
    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.post('/api/trips/:tripId/tasks/apply-distribution', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const membership = db.tripMembers.find((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!membership || membership.role !== 'admin') {
      res.status(403).json({ error: 'Only the trip admin can approve and save task distribution.' });
      return;
    }

    const memberIds = new Set(db.tripMembers.filter((m) => m.tripId === tripId).map((m) => m.userId));
    const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : [];

    for (const item of assignments) {
      const taskId = cleanString(item?.taskId, 64);
      const userId = cleanString(item?.userId, 64);
      const task = db.tasks.find((t) => t.id === taskId && t.tripId === tripId);
      if (task && memberIds.has(userId)) {
        task.assignedToUserId = userId;
      }
    }

    saveDb(db);
    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  // -------------------- ITINERARY --------------------
  app.post('/api/trips/:tripId/itinerary', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }

    const title = cleanString(req.body?.title, 100);
    const location = cleanString(req.body?.location, 120);
    const date = cleanString(req.body?.date, 10);
    const time = cleanString(req.body?.time, 10) || '09:00';
    const description = cleanString(req.body?.description, 320);
    const categoryRaw = cleanString(req.body?.category, 32);
    const vibeRaw = cleanString(req.body?.vibe, 32);
    const insiderTip = cleanString(req.body?.insiderTip, 260);
    const validCategories = ['Food', 'Sightseeing', 'Transit', 'Hidden Gem'];
    const validVibes = ['Must-See', 'Foodie', 'Relax', 'Photo Spots'];
    const estimatedCostMinor = req.body?.estimatedCost
      ? toMinorUnits(req.body.estimatedCost)
      : 0;

    if (title.length < 2) {
      res.status(400).json({ error: 'Please enter an activity name.' });
      return;
    }
    if (!isValidDateString(date)) {
      res.status(400).json({ error: 'Please select a valid date.' });
      return;
    }
    if (estimatedCostMinor === null) {
      res.status(400).json({ error: 'Estimated cost must be a valid non-negative amount.' });
      return;
    }

    db.itinerary.push({
      id: generateId('itin'),
      tripId,
      title,
      location,
      date,
      time,
      description,
      estimatedCostMinor,
      category: validCategories.includes(categoryRaw)
        ? (categoryRaw as 'Food' | 'Sightseeing' | 'Transit' | 'Hidden Gem')
        : undefined,
      vibe: validVibes.includes(vibeRaw)
        ? (vibeRaw as 'Must-See' | 'Foodie' | 'Relax' | 'Photo Spots')
        : undefined,
      insiderTip: insiderTip || undefined,
      createdByUserId: req.user!.id,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    res.status(201).json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.patch('/api/trips/:tripId/itinerary/:itemId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const { tripId, itemId } = req.params;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const membership = db.tripMembers.find((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!membership) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    const item = db.itinerary.find((i) => i.id === itemId && i.tripId === tripId);
    if (!item) {
      res.status(404).json({ error: 'Itinerary item not found.' });
      return;
    }
    if (item.createdByUserId !== req.user!.id && membership.role !== 'admin') {
      res.status(403).json({ error: 'Only the creator or trip admin can edit this item.' });
      return;
    }

    if (typeof req.body?.title === 'string') {
      const next = cleanString(req.body.title, 100);
      if (next.length >= 2) item.title = next;
    }
    if (typeof req.body?.location === 'string') item.location = cleanString(req.body.location, 120);
    if (typeof req.body?.date === 'string' && isValidDateString(req.body.date)) item.date = req.body.date;
    if (typeof req.body?.time === 'string') item.time = cleanString(req.body.time, 10);
    if (typeof req.body?.description === 'string') item.description = cleanString(req.body.description, 320);
    if ('category' in (req.body ?? {})) {
      const c = cleanString(req.body?.category, 32);
      item.category = ['Food', 'Sightseeing', 'Transit', 'Hidden Gem'].includes(c)
        ? (c as 'Food' | 'Sightseeing' | 'Transit' | 'Hidden Gem')
        : undefined;
    }
    if ('vibe' in (req.body ?? {})) {
      const v = cleanString(req.body?.vibe, 32);
      item.vibe = ['Must-See', 'Foodie', 'Relax', 'Photo Spots'].includes(v)
        ? (v as 'Must-See' | 'Foodie' | 'Relax' | 'Photo Spots')
        : undefined;
    }
    if ('insiderTip' in (req.body ?? {})) {
      const tip = cleanString(req.body?.insiderTip, 260);
      item.insiderTip = tip || undefined;
    }
    if ('estimatedCost' in (req.body ?? {})) {
      const minor = toMinorUnits(req.body?.estimatedCost ?? '0');
      if (minor !== null) item.estimatedCostMinor = minor;
    }

    saveDb(db);
    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.delete('/api/trips/:tripId/itinerary/:itemId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const { tripId, itemId } = req.params;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const membership = db.tripMembers.find((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!membership) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    const item = db.itinerary.find((i) => i.id === itemId && i.tripId === tripId);
    if (!item) {
      res.status(404).json({ error: 'Itinerary item not found.' });
      return;
    }
    if (item.createdByUserId !== req.user!.id && membership.role !== 'admin') {
      res.status(403).json({ error: 'Only the creator or trip admin can delete this item.' });
      return;
    }

    db.itinerary = db.itinerary.filter((i) => i.id !== itemId);
    saveDb(db);
    res.json({ trip: buildTripDetail(db, trip, req.user!.id) });
  });

  app.post('/api/trips/:tripId/itinerary/import-plan', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const planId = cleanString(req.body?.planId, 64);

    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const isMember = db.tripMembers.some((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!isMember) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    const plan = db.aiPlans.find((p) => p.id === planId && p.userId === req.user!.id);
    if (!plan) {
      res.status(404).json({ error: 'Saved AI plan not found.' });
      return;
    }

    const baseDate = new Date(trip.startDate + 'T00:00:00');
    const nowIso = new Date().toISOString();
    let added = 0;

    for (const day of plan.itinerary) {
      const targetDate = new Date(baseDate);
      targetDate.setDate(targetDate.getDate() + Math.max(0, day.day - 1));
      const isoDate = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`;
      for (const act of day.activities) {
        const totalEstMinor = Math.max(
          0,
          Math.round((Number(act.estimatedCostPerPerson) || 0) * plan.travellers * 100)
        );
        db.itinerary.push({
          id: generateId('itin'),
          tripId,
          title: act.title.slice(0, 100),
          location: act.location.slice(0, 120),
          date: isoDate,
          time: act.time.slice(0, 10) || '10:00',
          description: `${act.description} (Est. from AI plan)`.slice(0, 320),
          estimatedCostMinor: totalEstMinor,
          createdByUserId: req.user!.id,
          createdAt: nowIso,
        });
        added++;
      }
    }

    plan.tripId = tripId;
    saveDb(db);

    res.json({ addedCount: added, trip: buildTripDetail(db, trip, req.user!.id) });
  });

  // -------------------- GEMINI AI ROUTES --------------------
  app.get('/api/ai/plans', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const plans = db.aiPlans
      .filter((p) => p.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ plans });
  });

  app.post('/api/ai/plan', requireAiAuth, async (req: AuthedRequest, res: Response) => {
    const startingLocation = cleanString(req.body?.startingLocation, 100);
    const destination = cleanString(req.body?.destination, 100);
    const startDate = cleanString(req.body?.startDate, 10);
    const endDate = cleanString(req.body?.endDate, 10);
    const travellers = Math.min(30, Math.max(1, Math.round(Number(req.body?.travellers) || 1)));
    const totalBudget = Number(req.body?.totalBudget);
    const currencyRaw = cleanString(req.body?.currency, 3).toUpperCase() as CurrencyCode;
    const currency = VALID_CURRENCIES.includes(currencyRaw) ? currencyRaw : 'INR';
    const interests = cleanString(req.body?.interests, 240);
    const styleRaw = cleanString(req.body?.travelStyle, 20) as TravelStyle;
    const travelStyle = VALID_TRAVEL_STYLES.includes(styleRaw) ? styleRaw : 'Balanced';

    if (!destination || !startingLocation) {
      res.status(400).json({ error: 'Please enter both starting location and destination.' });
      return;
    }
    if (!isValidDateString(startDate) || !isValidDateString(endDate) || endDate < startDate) {
      res.status(400).json({ error: 'Please choose valid start and end dates.' });
      return;
    }
    if (!Number.isFinite(totalBudget) || totalBudget <= 0) {
      res.status(400).json({ error: 'Please enter a valid positive total budget.' });
      return;
    }

    try {
      const generated = await generateTravelPlanWithGemini({
        startingLocation,
        destination,
        startDate,
        endDate,
        travellers,
        totalBudget,
        currency,
        interests,
        travelStyle,
      });

      if (req.user) {
        const db = loadDb();
        const savedPlan = {
          ...generated,
          id: generateId('plan'),
          userId: req.user.id,
          createdAt: new Date().toISOString(),
        };
        db.aiPlans.unshift(savedPlan);
        saveDb(db);
        res.status(201).json({ plan: savedPlan });
        return;
      }

      res.status(200).json({ plan: generated });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode ?? 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Failed to generate travel plan.',
      });
    }
  });

  app.delete('/api/ai/plans/:planId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    db.aiPlans = db.aiPlans.filter((p) => !(p.id === req.params.planId && p.userId === req.user!.id));
    saveDb(db);
    res.json({ ok: true });
  });

  app.get('/api/ai/chat', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const messages = db.chatMessages
      .filter((m) => m.userId === req.user!.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    res.json({ messages });
  });

  app.post('/api/ai/chat', requireAiAuth, async (req: AuthedRequest, res: Response) => {
    const message = cleanString(req.body?.message, 800);
    if (!message) {
      res.status(400).json({ error: 'Please enter a message.' });
      return;
    }

    const rawHistory: unknown[] = Array.isArray(req.body?.history) ? req.body.history : [];
    const clientHistory = rawHistory
      .slice(-12)
      .filter(
        (m): m is { role: 'user' | 'assistant'; content: string } =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as Record<string, unknown>).role === 'user' || (m as Record<string, unknown>).role === 'assistant') &&
          typeof (m as Record<string, unknown>).content === 'string'
      )
      .map((m, idx) => ({
        id: `ctx_${idx}`,
        userId: req.firebaseUid ?? 'firebase',
        role: m.role,
        content: cleanString(m.content, 1200),
        createdAt: new Date().toISOString(),
      }));

    try {
      if (req.user) {
        const db = loadDb();
        const history = db.chatMessages
          .filter((m) => m.userId === req.user!.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const reply = await askTripGenieChat(history, message);
        const userMsg = {
          id: generateId('msg'),
          userId: req.user.id,
          role: 'user' as const,
          content: message,
          createdAt: new Date().toISOString(),
        };
        const assistantMsg = {
          id: generateId('msg'),
          userId: req.user.id,
          role: 'assistant' as const,
          content: reply,
          createdAt: new Date(Date.now() + 1).toISOString(),
        };
        db.chatMessages.push(userMsg, assistantMsg);
        saveDb(db);
        res.json({ userMessage: userMsg, assistantMessage: assistantMsg, reply });
        return;
      }

      const reply = await askTripGenieChat(clientHistory, message);
      res.json({ reply });
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode ?? 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to reply right now.',
      });
    }
  });

  app.delete('/api/ai/chat', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    db.chatMessages = db.chatMessages.filter((m) => m.userId !== req.user!.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/ai/distribute-tasks', requireAiAuth, async (req: AuthedRequest, res: Response) => {
    const tripName = cleanString(req.body?.tripName, 80) || 'Group Trip';
    const destination = cleanString(req.body?.destination, 100) || 'Destination';
    const notes = cleanString(req.body?.availabilityNotes, 400);
    const rawMembers = Array.isArray(req.body?.members) ? req.body.members : [];
    const rawTasks = Array.isArray(req.body?.openTasks) ? req.body.openTasks : [];

    const members: TripMemberView[] = rawMembers
      .slice(0, 50)
      .filter((m: unknown) => m && typeof m === 'object' && typeof (m as Record<string, unknown>).userId === 'string')
      .map((m: Record<string, unknown>) => ({
        userId: cleanString(m.userId, 128),
        fullName: cleanString(m.fullName, 80) || 'Member',
        username: cleanString(m.username, 32) || 'member',
        avatarColor: cleanString(m.avatarColor, 16) || '#0F766E',
        preferences: cleanString(m.preferences, 240),
        role: m.role === 'admin' ? 'admin' : 'member',
        joinedAt: cleanString(m.joinedAt, 40) || new Date().toISOString(),
      }));

    const openTasks = rawTasks
      .slice(0, 100)
      .filter((t: unknown) => t && typeof t === 'object' && typeof (t as Record<string, unknown>).id === 'string')
      .map((t: Record<string, unknown>) => ({
        id: cleanString(t.id, 128),
        tripId: cleanString(t.tripId, 128),
        title: cleanString(t.title, 100),
        description: cleanString(t.description, 320),
        assignedToUserId: typeof t.assignedToUserId === 'string' && t.assignedToUserId ? cleanString(t.assignedToUserId, 128) : null,
        dueDate: cleanString(t.dueDate, 10),
        priority: (['Low', 'Medium', 'High'].includes(String(t.priority)) ? String(t.priority) : 'Medium') as TaskPriority,
        status: (['To Do', 'In Progress', 'Completed'].includes(String(t.status)) ? String(t.status) : 'To Do') as TaskStatus,
        createdByUserId: cleanString(t.createdByUserId, 128),
        createdAt: cleanString(t.createdAt, 40) || new Date().toISOString(),
      }));

    if (openTasks.length === 0) {
      res.status(400).json({ error: 'Add at least one open task before distributing with AI.' });
      return;
    }
    if (members.length === 0) {
      res.status(400).json({ error: 'Add group members before distributing tasks.' });
      return;
    }

    try {
      const distribution = await suggestTaskDistributionWithGemini(
        tripName,
        destination,
        members,
        openTasks,
        notes
      );
      res.json(distribution);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode ?? 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to generate task distribution.',
      });
    }
  });

  app.post('/api/trips/:tripId/ai/distribute-tasks', requireAuth, async (req: AuthedRequest, res: Response) => {
    const db = loadDb();
    const tripId = req.params.tripId;
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) {
      res.status(404).json({ error: 'Trip not found.' });
      return;
    }
    const membership = db.tripMembers.find((m) => m.tripId === tripId && m.userId === req.user!.id);
    if (!membership) {
      res.status(403).json({ error: 'You do not have access to this trip.' });
      return;
    }
    const members = getTripMembersView(db, tripId);
    const openTasks = db.tasks.filter((t) => t.tripId === tripId && t.status !== 'Completed');
    if (openTasks.length === 0) {
      res.status(400).json({ error: 'Add at least one open task before distributing with AI.' });
      return;
    }
    if (members.length === 0) {
      res.status(400).json({ error: 'Add group members before distributing tasks.' });
      return;
    }

    const notes = cleanString(req.body?.availabilityNotes, 400);
    try {
      const distribution = await suggestTaskDistributionWithGemini(
        trip.name,
        trip.destination,
        members,
        openTasks,
        notes
      );
      res.json(distribution);
    } catch (error) {
      const status = (error as { statusCode?: number })?.statusCode ?? 500;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Unable to generate task distribution.',
      });
    }
  });

  // Catch-all JSON 404 for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // -------------------- VITE / STATIC SERVING --------------------
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TripGenie server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TripGenie server:', err);
  process.exit(1);
});
