export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export type ExpenseCategory =
  | 'Hotel'
  | 'Food'
  | 'Transportation'
  | 'Activities'
  | 'Shopping'
  | 'Other';

export type SplitMethod = 'equal' | 'custom';

export type TaskStatus = 'To Do' | 'In Progress' | 'Completed';

export type TaskPriority = 'Low' | 'Medium' | 'High';

export type TravelStyle = 'Budget' | 'Balanced' | 'Premium';

export type SettlementStatus = 'marked_paid' | 'confirmed';

export type CoverTheme = 'goa' | 'manali' | 'jaipur' | 'kerala' | 'planner';

export interface PublicUser {
  id: string;
  fullName: string;
  username: string;
  bio: string;
  preferences: string;
  avatarColor: string;
  profilePicture?: string;
  createdAt: string;
}

export interface TripMemberView {
  userId: string;
  fullName: string;
  username: string;
  avatarColor: string;
  profilePicture?: string;
  preferences: string;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface ExpenseShare {
  userId: string;
  amountMinor: number;
}

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  amountMinor: number;
  paidByUserId: string;
  category: ExpenseCategory;
  date: string; // YYYY-MM-DD
  splitMethod: SplitMethod;
  shares: ExpenseShare[];
  description: string;
  createdByUserId: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface SettlementRecord {
  id: string;
  tripId: string;
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
  status: SettlementStatus;
  note: string;
  createdAt: string;
  confirmedAt?: string;
}

export interface MemberBalance {
  userId: string;
  fullName: string;
  username: string;
  avatarColor: string;
  paidMinor: number;
  shareMinor: number;
  settlementsPaidMinor: number;
  settlementsReceivedMinor: number;
  netMinor: number; // positive => should receive, negative => owes
  owesMinor: number;
  receivesMinor: number;
}

export interface SettlementSuggestion {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amountMinor: number;
}

export interface FinancialSummary {
  currency: CurrencyCode;
  totalBudgetMinor: number;
  totalSpentMinor: number;
  remainingBudgetMinor: number;
  balances: MemberBalance[];
  suggestions: SettlementSuggestion[];
  categoryTotals: Array<{ category: ExpenseCategory; amountMinor: number }>;
}

export interface TripTask {
  id: string;
  tripId: string;
  title: string;
  description: string;
  assignedToUserId: string | null;
  dueDate: string; // YYYY-MM-DD or ''
  priority: TaskPriority;
  status: TaskStatus;
  createdByUserId: string;
  createdAt: string;
  isDemo?: boolean;
}

export type ItineraryCategory = 'Food' | 'Sightseeing' | 'Transit' | 'Hidden Gem';

export type ItineraryVibe = 'Must-See' | 'Foodie' | 'Relax' | 'Photo Spots';

export interface ItineraryItem {
  id: string;
  tripId: string;
  title: string;
  location: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  description: string;
  estimatedCostMinor: number;
  category?: ItineraryCategory;
  vibe?: ItineraryVibe;
  insiderTip?: string;
  createdByUserId: string;
  createdAt: string;
  isDemo?: boolean;
}

export interface TripSummary {
  id: string;
  name: string;
  destination: string;
  startingLocation: string;
  startDate: string;
  endDate: string;
  totalBudgetMinor: number;
  totalSpentMinor: number;
  currency: CurrencyCode;
  description: string;
  inviteCode: string;
  coverTheme: CoverTheme;
  creatorId: string;
  memberCount: number;
  role: 'admin' | 'member';
  status: 'upcoming' | 'active' | 'completed';
  pendingTasksCount: number;
  isDemo?: boolean;
}

export interface TripDetail {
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
  role: 'admin' | 'member';
  status: 'upcoming' | 'active' | 'completed';
  createdAt: string;
  isDemo?: boolean;
  members: TripMemberView[];
  expenses: Expense[];
  settlements: SettlementRecord[];
  tasks: TripTask[];
  itinerary: ItineraryItem[];
  finance: FinancialSummary;
}

export interface DashboardData {
  upcomingTrips: number;
  activeTrips: number;
  totalTrips: number;
  pendingPaymentsMinor: number;
  pendingPaymentsCurrency: CurrencyCode;
  pendingPaymentsCount: number;
  pendingTasksCount: number;
  trips: TripSummary[];
  recentPendingPayments: Array<{
    tripId: string;
    tripName: string;
    currency: CurrencyCode;
    direction: 'owe' | 'receive' | 'confirm';
    otherName: string;
    amountMinor: number;
  }>;
}

export interface AIPlanDayActivity {
  time: string;
  title: string;
  location: string;
  description: string;
  estimatedCostPerPerson: number;
}

export interface AIPlanDay {
  day: number;
  date?: string;
  theme: string;
  activities: AIPlanDayActivity[];
  foodRecommendations: string[];
}

export interface AIPlanData {
  id: string;
  userId: string;
  tripId?: string;
  startingLocation: string;
  destination: string;
  startDate: string;
  endDate: string;
  travellers: number;
  totalBudget: number;
  currency: CurrencyCode;
  interests: string;
  travelStyle: TravelStyle;
  summary: string;
  affordableSuggestions: string[];
  transportationSuggestions: string[];
  placesToVisit: string[];
  foodHighlights: string[];
  estimatedCosts: {
    accommodation: number;
    food: number;
    transportation: number;
    activities: number;
    buffer: number;
    total: number;
  };
  itinerary: AIPlanDay[];
  pricingNote: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface AITaskSuggestion {
  taskId: string;
  taskTitle: string;
  suggestedUserId: string;
  suggestedUserName: string;
  reason: string;
}

export interface AITaskDistributionResponse {
  summary: string;
  suggestions: AITaskSuggestion[];
}
