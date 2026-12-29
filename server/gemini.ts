import { GoogleGenAI } from '@google/genai';
import type {
  AIPlanData,
  AITaskDistributionResponse,
  ChatMessage,
  CurrencyCode,
  TravelStyle,
  TripMemberView,
  TripTask,
} from '../shared/types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const msg = error instanceof Error ? error.message : String(error);
  const statusCode = (error as { status?: number; statusCode?: number })?.statusCode ??
    (error as { status?: number })?.status;

  if (statusCode === 503 || msg.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message: 'AI features require a Gemini API key configured in Settings > Secrets.',
    };
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || statusCode === 403) {
    return {
      status: 403,
      message: 'The Gemini API key appears invalid or lacks permission. Please verify it in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || statusCode === 429) {
    return {
      status: 429,
      message: 'AI rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 502,
    message: 'Unable to reach Gemini right now. Please try again in a moment.',
  };
}

function extractJsonObject<T>(rawText: string | undefined): T {
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }
  const trimmed = rawText.trim();
  const withoutFence = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(withoutFence) as T;
}

export interface GeneratePlanInput {
  startingLocation: string;
  destination: string;
  startDate: string;
  endDate: string;
  travellers: number;
  totalBudget: number;
  currency: CurrencyCode;
  interests: string;
  travelStyle: TravelStyle;
}

export async function generateTravelPlanWithGemini(
  input: GeneratePlanInput
): Promise<Omit<AIPlanData, 'id' | 'userId' | 'tripId' | 'createdAt'>> {
  const ai = getGeminiClient();

  const startMs = Date.parse(input.startDate);
  const endMs = Date.parse(input.endDate);
  const computedDays =
    !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs
      ? Math.min(10, Math.max(1, Math.round((endMs - startMs) / 86400000) + 1))
      : 3;

  const prompt = [
    `Create a practical, realistic ${computedDays}-day group travel plan for TripGenie.`,
    `Starting location: ${input.startingLocation}`,
    `Destination: ${input.destination}`,
    `Dates: ${input.startDate} to ${input.endDate}`,
    `Number of travellers: ${input.travellers}`,
    `Total group budget: ${input.totalBudget} ${input.currency}`,
    `Travel style: ${input.travelStyle}`,
    `Interests: ${input.interests || 'Sightseeing, local food, relaxing, group experiences'}`,
    '',
    'Requirements:',
    '- All costs must be clearly treated as rough estimated figures in the requested currency (' + input.currency + '). Never claim live availability or guaranteed pricing.',
    '- Keep estimated total close to or below the user budget when style is Budget, balanced for Balanced, and upgraded appropriately for Premium.',
    '- Include practical affordable tips, realistic day-by-day activities, local food recommendations, and transport suggestions.',
    `- Generate exactly ${computedDays} days in the itinerary array.`,
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are TripGenie, a helpful group travel planner. Provide accurate, realistic, budget-conscious travel itineraries tailored for groups of friends. Clearly label all costs as estimated approximations and never claim live availability or real-time booking prices.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            affordableSuggestions: { type: 'array', items: { type: 'string' } },
            transportationSuggestions: { type: 'array', items: { type: 'string' } },
            placesToVisit: { type: 'array', items: { type: 'string' } },
            foodHighlights: { type: 'array', items: { type: 'string' } },
            estimatedCosts: {
              type: 'object',
              properties: {
                accommodation: { type: 'number' },
                food: { type: 'number' },
                transportation: { type: 'number' },
                activities: { type: 'number' },
                buffer: { type: 'number' },
                total: { type: 'number' },
              },
              required: ['accommodation', 'food', 'transportation', 'activities', 'buffer', 'total'],
            },
            itinerary: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  day: { type: 'integer' },
                  date: { type: 'string' },
                  theme: { type: 'string' },
                  activities: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        time: { type: 'string' },
                        title: { type: 'string' },
                        location: { type: 'string' },
                        description: { type: 'string' },
                        estimatedCostPerPerson: { type: 'number' },
                      },
                      required: ['time', 'title', 'location', 'description', 'estimatedCostPerPerson'],
                    },
                  },
                  foodRecommendations: { type: 'array', items: { type: 'string' } },
                },
                required: ['day', 'theme', 'activities', 'foodRecommendations'],
              },
            },
            pricingNote: { type: 'string' },
          },
          required: [
            'summary',
            'affordableSuggestions',
            'transportationSuggestions',
            'placesToVisit',
            'foodHighlights',
            'estimatedCosts',
            'itinerary',
            'pricingNote',
          ],
        },
      },
    });

    const parsed = extractJsonObject<{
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
      itinerary: AIPlanData['itinerary'];
      pricingNote: string;
    }>(interaction.output_text);

    return {
      ...input,
      ...parsed,
      pricingNote:
        parsed.pricingNote ||
        'All prices are AI-generated estimates for planning only. Live fares, hotel rates, and availability may vary.',
    };
  } catch (error) {
    const formatted = formatGeminiError(error);
    const err = new Error(formatted.message);
    (err as Error & { statusCode?: number }).statusCode = formatted.status;
    throw err;
  }
}

export async function askTripGenieChat(
  history: ChatMessage[],
  userMessage: string
): Promise<string> {
  const ai = getGeminiClient();

  // Keep the most recent 16 messages for clean bounded multi-turn context
  const recent = history.slice(-16);
  const inputTurns = [
    ...recent.map((m) =>
      m.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
    ),
    { type: 'user_input' as const, content: [{ type: 'text' as const, text: userMessage }] },
  ];

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputTurns,
      system_instruction:
        'You are TripGenie, a friendly, concise group travel assistant. Help friends plan affordable itineraries, reduce travel expenses, create packing lists, and discover fun group activities. Format responses cleanly with short paragraphs and simple bullet lists. Never calculate personal expense splits or payment balances (remind them to use the Expenses tab for exact math). Always clarify that any suggested prices are rough estimates, not live rates.',
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Empty response from Gemini.');
    }
    return text;
  } catch (error) {
    const formatted = formatGeminiError(error);
    const err = new Error(formatted.message);
    (err as Error & { statusCode?: number }).statusCode = formatted.status;
    throw err;
  }
}

export async function suggestTaskDistributionWithGemini(
  tripName: string,
  destination: string,
  members: TripMemberView[],
  tasks: TripTask[],
  availabilityNotes: string
): Promise<AITaskDistributionResponse> {
  const ai = getGeminiClient();

  const memberContext = members.map((m) => ({
    id: m.userId,
    name: m.fullName,
    preferences: m.preferences || 'No preference specified',
    currentAssignedCount: tasks.filter(
      (t) => t.assignedToUserId === m.userId && t.status !== 'Completed'
    ).length,
  }));

  const taskContext = tasks
    .filter((t) => t.status !== 'Completed')
    .map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      priority: t.priority,
      dueDate: t.dueDate || 'Flexible',
      currentAssigneeId: t.assignedToUserId,
    }));

  const prompt = [
    `Suggest a fair, balanced task distribution for the group trip "${tripName}" to ${destination}.`,
    '',
    'Group members:',
    JSON.stringify(memberContext, null, 2),
    '',
    'Open (non-completed) tasks to distribute:',
    JSON.stringify(taskContext, null, 2),
    '',
    `Additional availability or preference notes from the organizer: ${availabilityNotes || 'None provided'}`,
    '',
    'Instructions:',
    '- Assign EVERY listed open task to exactly ONE valid member ID from the provided Group members list.',
    '- Balance total workload and task complexity/priority fairly across all group members.',
    '- Respect member preferences and availability notes whenever possible.',
    '- Keep each reason brief (1 short sentence).',
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'You are TripGenie, a fair group trip coordinator. Analyze task complexity, priority, member count, existing assignments, and preferences to suggest an equitable task allocation. Only use exact member IDs and task IDs provided.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            suggestions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  taskId: { type: 'string' },
                  taskTitle: { type: 'string' },
                  suggestedUserId: { type: 'string' },
                  suggestedUserName: { type: 'string' },
                  reason: { type: 'string' },
                },
                required: ['taskId', 'taskTitle', 'suggestedUserId', 'suggestedUserName', 'reason'],
              },
            },
          },
          required: ['summary', 'suggestions'],
        },
      },
    });

    const parsed = extractJsonObject<AITaskDistributionResponse>(interaction.output_text);
    const validMemberMap = new Map(members.map((m) => [m.userId, m.fullName]));
    const validTaskMap = new Map(taskContext.map((t) => [t.id, t.title]));

    // Sanitize IDs strictly to guarantee valid trip members and tasks
    const sanitizedSuggestions = (parsed.suggestions ?? [])
      .filter((s) => validTaskMap.has(s.taskId) && validMemberMap.has(s.suggestedUserId))
      .map((s) => ({
        taskId: s.taskId,
        taskTitle: validTaskMap.get(s.taskId)!,
        suggestedUserId: s.suggestedUserId,
        suggestedUserName: validMemberMap.get(s.suggestedUserId)!,
        reason: s.reason || 'Balanced workload allocation.',
      }));

    // Ensure every open task gets a valid suggestion if the model omitted one
    const includedTaskIds = new Set(sanitizedSuggestions.map((s) => s.taskId));
    let fallbackIdx = 0;
    for (const task of taskContext) {
      if (!includedTaskIds.has(task.id) && members.length > 0) {
        const chosen = members[fallbackIdx % members.length];
        fallbackIdx++;
        sanitizedSuggestions.push({
          taskId: task.id,
          taskTitle: task.title,
          suggestedUserId: chosen.userId,
          suggestedUserName: chosen.fullName,
          reason: 'Assigned to keep group workload balanced.',
        });
      }
    }

    return {
      summary: parsed.summary || 'Balanced task distribution prepared for your review.',
      suggestions: sanitizedSuggestions,
    };
  } catch (error) {
    const formatted = formatGeminiError(error);
    const err = new Error(formatted.message);
    (err as Error & { statusCode?: number }).statusCode = formatted.status;
    throw err;
  }
}
