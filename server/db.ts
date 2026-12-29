import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AIPlanData,
  ChatMessage,
  CoverTheme,
  CurrencyCode,
  Expense,
  ItineraryItem,
  PublicUser,
  SettlementRecord,
  TripTask,
} from '../shared/types.ts';
import { computeEqualShares } from '../shared/currency.ts';

export interface StoredUser extends PublicUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredSession {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface StoredTrip {
  id: string;
  name: string;
  destination: string;
  startingLocation: string;
  startDate: string;
  endDate: string;
  totalBudgetMinor: number;
  currency: CurrencyCode;
  description: string;
  inviteCode: string;
  coverTheme: CoverTheme;
  creatorId: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface StoredTripMember {
  tripId: string;
  userId: string;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface DatabaseSchema {
  users: StoredUser[];
  sessions: StoredSession[];
  trips: StoredTrip[];
  tripMembers: StoredTripMember[];
  expenses: Expense[];
  settlements: SettlementRecord[];
  tasks: TripTask[];
  itinerary: ItineraryItem[];
  aiPlans: AIPlanData[];
  chatMessages: ChatMessage[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'tripgenie-db.json');

const AVATAR_COLORS = [
  '#6C4CE3',
  '#45B7E8',
  '#FF9F43',
  '#10B981',
  '#EC4899',
  '#6366F1',
  '#14B8A6',
  '#F59E0B',
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    bio: user.bio,
    preferences: user.preferences,
    avatarColor: user.avatarColor,
    createdAt: user.createdAt,
  };
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateInviteCode(existingCodes: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    if (!existingCodes.has(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function addDaysIso(base: Date, days: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildSeedDatabase(): DatabaseSchema {
  const now = new Date();
  const nowIso = now.toISOString();

  const makeDemoUser = (
    id: string,
    fullName: string,
    username: string,
    bio: string,
    preferences: string,
    color: string
  ): StoredUser => {
    const { hash, salt } = hashPassword('demo1234');
    return {
      id,
      fullName,
      username,
      bio,
      preferences,
      avatarColor: color,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: nowIso,
    };
  };

  const rahul = makeDemoUser(
    'usr_demo_rahul',
    'Rahul Sharma',
    'rahul',
    'Demo organizer who loves beach trips and spreadsheet-free splits.',
    'Comfortable handling bookings and logistics.',
    '#6C4CE3'
  );
  const amit = makeDemoUser(
    'usr_demo_amit',
    'Amit Verma',
    'amit',
    'Demo traveler focused on trains, road trips, and cafés.',
    'Great with route planning and transport bookings.',
    '#45B7E8'
  );
  const priya = makeDemoUser(
    'usr_demo_priya',
    'Priya Patel',
    'priya',
    'Demo foodie discovering coastal shacks and local markets.',
    'Prefers food research and restaurant reservations.',
    '#FF9F43'
  );
  const sneha = makeDemoUser(
    'usr_demo_sneha',
    'Sneha Nair',
    'sneha',
    'Demo explorer who curates sunsets, forts, and water sports.',
    'Enjoys planning sightseeing and group activities.',
    '#10B981'
  );
  const arjun = makeDemoUser(
    'usr_demo_arjun',
    'Arjun Mehta',
    'arjun',
    'Demo planner keeping everyone moving on time.',
    'Good at coordinating local rentals and schedules.',
    '#EC4899'
  );

  const memberIds = [rahul.id, amit.id, priya.id, sneha.id, arjun.id];

  const goaStart = addDaysIso(now, 14);
  const goaEnd = addDaysIso(now, 17);
  const manaliStart = addDaysIso(now, 45);
  const manaliEnd = addDaysIso(now, 49);

  const goaTrip: StoredTrip = {
    id: 'trip_demo_goa',
    name: 'Goa Beach Weekend (Demo)',
    destination: 'North & South Goa, India',
    startingLocation: 'Mumbai',
    startDate: goaStart,
    endDate: goaEnd,
    totalBudgetMinor: 4000000, // ₹40,000
    currency: 'INR',
    description:
      'Sample group trip with 5 friends exploring Candolim beaches, heritage forts, seafood shacks, and sunset cruises. Demo data for testing splits and AI planning.',
    inviteCode: 'GOA2026',
    coverTheme: 'goa',
    creatorId: rahul.id,
    createdAt: nowIso,
    isDemo: true,
  };

  const manaliTrip: StoredTrip = {
    id: 'trip_demo_manali',
    name: 'Manali Valley Retreat (Demo)',
    destination: 'Manali, Himachal Pradesh',
    startingLocation: 'Delhi',
    startDate: manaliStart,
    endDate: manaliEnd,
    totalBudgetMinor: 6000000, // ₹60,000
    currency: 'INR',
    description:
      'Sample mountain escape to Old Manali, Solang Valley, and riverside cafés. Demo data to preview upcoming trips.',
    inviteCode: 'HIM2026',
    coverTheme: 'manali',
    creatorId: rahul.id,
    createdAt: nowIso,
    isDemo: true,
  };

  const tripMembers: StoredTripMember[] = [
    ...memberIds.map((userId) => ({
      tripId: goaTrip.id,
      userId,
      role: (userId === rahul.id ? 'admin' : 'member') as 'admin' | 'member',
      joinedAt: nowIso,
    })),
    { tripId: manaliTrip.id, userId: rahul.id, role: 'admin', joinedAt: nowIso },
    { tripId: manaliTrip.id, userId: amit.id, role: 'member', joinedAt: nowIso },
    { tripId: manaliTrip.id, userId: priya.id, role: 'member', joinedAt: nowIso },
  ];

  const expenses: Expense[] = [
    {
      id: 'exp_demo_hotel',
      tripId: goaTrip.id,
      title: 'Coastal Villa & Hotel Stay',
      amountMinor: 1000000, // ₹10,000 (₹2,000 each)
      paidByUserId: rahul.id,
      category: 'Hotel',
      date: addDaysIso(now, -2),
      splitMethod: 'equal',
      shares: computeEqualShares(1000000, memberIds),
      description: '3 nights near Candolim beach (demo booking deposit split equally among 5 friends).',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'exp_demo_train',
      tripId: goaTrip.id,
      title: 'Konkan Express Train Tickets',
      amountMinor: 450000, // ₹4,500 (₹900 each)
      paidByUserId: amit.id,
      category: 'Transportation',
      date: addDaysIso(now, -1),
      splitMethod: 'equal',
      shares: computeEqualShares(450000, memberIds),
      description: 'Round-trip sleeper/3AC tickets from Mumbai to Thivim (demo).',
      createdByUserId: amit.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'exp_demo_dinner',
      tripId: goaTrip.id,
      title: 'Welcome Seafood & Shack Dinner',
      amountMinor: 350000, // ₹3,500 (₹700 each)
      paidByUserId: priya.id,
      category: 'Food',
      date: addDaysIso(now, 0),
      splitMethod: 'equal',
      shares: computeEqualShares(350000, memberIds),
      description: 'Pre-booked beachside table budget for Day 1 dinner (demo).',
      createdByUserId: priya.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'exp_demo_scooters',
      tripId: goaTrip.id,
      title: 'Scooter Rentals & Fuel Pool',
      amountMinor: 200000, // ₹2,000 (₹400 each)
      paidByUserId: arjun.id,
      category: 'Activities',
      date: addDaysIso(now, 0),
      splitMethod: 'equal',
      shares: computeEqualShares(200000, memberIds),
      description: '3 scooters for North Goa sightseeing and Chapora Fort ride (demo).',
      createdByUserId: arjun.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'exp_demo_manali_cab',
      tripId: manaliTrip.id,
      title: 'Volvo Bus Advance Deposit',
      amountMinor: 480000, // ₹4,800 (₹1,600 each)
      paidByUserId: rahul.id,
      category: 'Transportation',
      date: addDaysIso(now, -1),
      splitMethod: 'equal',
      shares: computeEqualShares(480000, [rahul.id, amit.id, priya.id]),
      description: 'Overnight Volvo coach seats from Delhi to Manali (demo).',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
  ];

  const tasks: TripTask[] = [
    {
      id: 'tsk_demo_1',
      tripId: goaTrip.id,
      title: 'Confirm villa check-in timing',
      description: 'Call property host to confirm early luggage drop-off at 10 AM.',
      assignedToUserId: rahul.id,
      dueDate: addDaysIso(now, 5),
      priority: 'High',
      status: 'Completed',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'tsk_demo_2',
      tripId: goaTrip.id,
      title: 'Download train e-tickets offline',
      description: 'Share PDF copy of tickets in group chat before departure.',
      assignedToUserId: amit.id,
      dueDate: addDaysIso(now, 7),
      priority: 'Medium',
      status: 'In Progress',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'tsk_demo_3',
      tripId: goaTrip.id,
      title: 'Shortlist budget-friendly cafés in Anjuna',
      description: 'Pick 4 breakfast and sunset dinner spots with vegetarian options.',
      assignedToUserId: priya.id,
      dueDate: addDaysIso(now, 8),
      priority: 'Medium',
      status: 'To Do',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'tsk_demo_4',
      tripId: goaTrip.id,
      title: 'Plan water sports & fort route',
      description: 'Compare prices for parasailing and Mapusa market timing.',
      assignedToUserId: sneha.id,
      dueDate: addDaysIso(now, 9),
      priority: 'Medium',
      status: 'To Do',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'tsk_demo_5',
      tripId: goaTrip.id,
      title: 'Arrange Thivim station cab pickup',
      description: 'Book an Innova/SUV for all 5 travelers and luggage.',
      assignedToUserId: arjun.id,
      dueDate: addDaysIso(now, 10),
      priority: 'High',
      status: 'To Do',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'tsk_demo_6',
      tripId: goaTrip.id,
      title: 'Pack shared first-aid & sunscreen kit',
      description: 'Include SPF 50, band-aids, motion-sickness tablets, and reusable bottles.',
      assignedToUserId: null,
      dueDate: addDaysIso(now, 12),
      priority: 'Low',
      status: 'To Do',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'tsk_demo_7',
      tripId: goaTrip.id,
      title: 'Verify driver licenses for scooter rentals',
      description: 'Ensure everyone riding carries original physical DL cards.',
      assignedToUserId: null,
      dueDate: addDaysIso(now, 11),
      priority: 'Medium',
      status: 'To Do',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
  ];

  const itinerary: ItineraryItem[] = [
    {
      id: 'itin_demo_1',
      tripId: goaTrip.id,
      title: 'Arrive at Thivim Station & Coastal Villa Check-in',
      location: 'Candolim, North Goa',
      date: goaStart,
      time: '11:00',
      description: 'Grab warm filter coffee en route, drop bags at the villa, and pick up scooters for the weekend.',
      estimatedCostMinor: 120000,
      category: 'Transit',
      vibe: 'Must-See',
      insiderTip: 'Book a pre-paid taxi at the station counter for fair rates, and snap quick photos of every scooter before riding off.',
      createdByUserId: rahul.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'itin_demo_2',
      tripId: goaTrip.id,
      title: 'Sunset at Chapora Fort & Vagator Cliff',
      location: 'Chapora, North Goa',
      date: goaStart,
      time: '16:30',
      description: 'Golden hour viewpoint overlooking the Arabian Sea and Chapora River estuary, followed by a coastal shack dinner.',
      estimatedCostMinor: 250000,
      category: 'Sightseeing',
      vibe: 'Photo Spots',
      insiderTip: 'Walk to the far northwest bastion 30 minutes before sunset to avoid the main crowd and catch cleaner backlit frames.',
      createdByUserId: sneha.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'itin_demo_2b',
      tripId: goaTrip.id,
      title: 'Lantern-Lit Goan Seafood Dinner',
      location: 'Anjuna Beach Road',
      date: goaStart,
      time: '20:00',
      description: 'Shared plates of butter-garlic prawns, prawn curry rice, and kokum coolers by the waves.',
      estimatedCostMinor: 350000,
      category: 'Food',
      vibe: 'Foodie',
      insiderTip: 'Ask for the daily line-caught fish rather than printed menu specials—it is fresher and usually priced better for groups.',
      createdByUserId: priya.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'itin_demo_3',
      tripId: goaTrip.id,
      title: 'Fontainhas Latin Quarter Heritage Walk',
      location: 'Panjim, Goa',
      date: addDaysIso(now, 15),
      time: '09:30',
      description: 'Stroll past indigo and ochre Portuguese-era villas, vintage bakeries, and quiet courtyard galleries.',
      estimatedCostMinor: 80000,
      category: 'Hidden Gem',
      vibe: 'Photo Spots',
      insiderTip: 'Start before 10 AM while the morning light hits the tiled roofs softly, and respect residents by keeping voices low in narrow lanes.',
      createdByUserId: priya.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'itin_demo_3b',
      tripId: goaTrip.id,
      title: 'Afternoon Bakery Stop & Mandovi Riverfront',
      location: 'Panjim Old Town',
      date: addDaysIso(now, 15),
      time: '13:00',
      description: 'Traditional Goan poee sandwiches, bebinca pastries, and shaded riverside coffee.',
      estimatedCostMinor: 110000,
      category: 'Food',
      vibe: 'Foodie',
      insiderTip: 'Ask for freshly baked chorizo or mushroom poee right out of the wood-fired oven before it sells out around 2 PM.',
      createdByUserId: amit.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'itin_demo_4',
      tripId: goaTrip.id,
      title: 'Morning Beach Swim & Quiet Shack Lounging',
      location: 'Ashwem Beach, North Goa',
      date: addDaysIso(now, 16),
      time: '09:30',
      description: 'Unwind on a calmer stretch of golden sand away from crowded strips with books and cold coconuts.',
      estimatedCostMinor: 150000,
      category: 'Sightseeing',
      vibe: 'Relax',
      insiderTip: 'Most beachfront sunbeds are complimentary as long as your group orders a few drinks or a light lunch.',
      createdByUserId: arjun.id,
      createdAt: nowIso,
      isDemo: true,
    },
    {
      id: 'itin_demo_5',
      tripId: goaTrip.id,
      title: 'Arambol Sweet Water Lake Hidden Trail',
      location: 'North Arambol Cliff',
      date: addDaysIso(now, 16),
      time: '15:30',
      description: 'Follow the coastal rocky footpath to a secluded freshwater lagoon framed by swaying palms.',
      estimatedCostMinor: 40000,
      category: 'Hidden Gem',
      vibe: 'Relax',
      insiderTip: 'Wear grippy sandals instead of flip-flops for the 10-minute cliff walk, and bring a dry bag for phones.',
      createdByUserId: sneha.id,
      createdAt: nowIso,
      isDemo: true,
    },
  ];

  const settlements: SettlementRecord[] = [
    {
      id: 'set_demo_1',
      tripId: goaTrip.id,
      fromUserId: sneha.id,
      toUserId: rahul.id,
      amountMinor: 100000, // ₹1,000 demo partial payment awaiting Rahul's confirmation
      status: 'marked_paid',
      note: 'UPI advance share (demo pending confirmation)',
      createdAt: nowIso,
    },
  ];

  return {
    users: [rahul, amit, priya, sneha, arjun],
    sessions: [],
    trips: [goaTrip, manaliTrip],
    tripMembers,
    expenses,
    settlements,
    tasks,
    itinerary,
    aiPlans: [],
    chatMessages: [],
  };
}

let cachedDb: DatabaseSchema | null = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      cachedDb = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        trips: Array.isArray(parsed.trips) ? parsed.trips : [],
        tripMembers: Array.isArray(parsed.tripMembers) ? parsed.tripMembers : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        settlements: Array.isArray(parsed.settlements) ? parsed.settlements : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        itinerary: Array.isArray(parsed.itinerary) ? parsed.itinerary : [],
        aiPlans: Array.isArray(parsed.aiPlans) ? parsed.aiPlans : [],
        chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
      };
      return cachedDb;
    } catch {
      // Back up corrupt file and re-seed cleanly
      const backupPath = `${DB_FILE}.bak-${Date.now()}`;
      try {
        fs.renameSync(DB_FILE, backupPath);
      } catch {
        // ignore rename errors
      }
    }
  }
  cachedDb = buildSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: DatabaseSchema): void {
  ensureDir();
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
}

export function pruneExpiredSessions(db: DatabaseSchema): void {
  const now = Date.now();
  const before = db.sessions.length;
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
  if (db.sessions.length !== before) {
    saveDb(db);
  }
}
