import AsyncStorage from '@react-native-async-storage/async-storage';
import roadmapsData from '../../assets/data/roadmaps.json';
import { Book, CareerRoadmap, RoadmapMilestone } from '../types';
import { getReadableShelfName } from '../utils/shelfUtils';

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  proposedRoadmap?: CareerRoadmap | null;
  roadmapDecision?: 'accepted' | 'dismissed' | null;
}

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'openai/gpt-oss-120b';
const CHAT_STORAGE_PREFIX = '@cit_library_ai_chat_v1_';

export const DEFAULT_WELCOME_MESSAGE: AIChatMessage = {
  id: 'welcome-msg',
  role: 'assistant',
  text: 'Hi! Ask me anything about your courses, where to find books in the library, or tell me your goal and I will build a custom roadmap.'
};

function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function retrieveRelevantContext(queryText: string, books: Book[]) {
  const tokens = tokenizeQuery(queryText);

  const scoredBooks = books
    .map((b) => {
      const hay = `${b.title} ${b.author} ${b.category} ${(b.keyTopics || []).join(' ')} ${(b.subjectsServed || []).join(' ')} ${b.description || ''}`.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (b.title.toLowerCase().includes(t)) score += 4;
        if (b.category.toLowerCase().includes(t)) score += 3;
        if (hay.includes(t)) score += 1.5;
      }
      const avail =
        typeof b.availableCount === 'number'
          ? b.availableCount
          : b.status === 'on_shelf'
          ? 1
          : 0;
      if (avail > 0) score += 0.5;
      return { book: b, score, avail };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  const catalogLines = scoredBooks
    .map(
      ({ book: b, avail }) =>
        `- "${b.title}" by ${b.author} | Dept: ${b.category} | Location: ${getReadableShelfName(b.shelfId)} | ${avail} available`
    )
    .join('\n');

  const builtInRoadmaps = roadmapsData as CareerRoadmap[];
  const scoredMilestones: { rmTitle: string; m: RoadmapMilestone; score: number }[] = [];
  for (const rm of builtInRoadmaps) {
    for (const m of rm.milestones) {
      const hay = `${rm.title} ${rm.department} ${m.title} ${m.description} ${m.topics.join(' ')} ${m.bookKeywords.join(' ')}`.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (m.title.toLowerCase().includes(t)) score += 3;
        if (hay.includes(t)) score += 1.5;
      }
      scoredMilestones.push({ rmTitle: rm.title, m, score });
    }
  }
  const topMilestones = scoredMilestones
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ rmTitle, m }) => {
      const resList = m.resources.map((r) => `${r.kind}: ${r.label}${r.url ? ` (${r.url})` : ''}`).join(', ');
      return `- [${rmTitle}] ${m.title} (${m.level}): ${m.description} | Topics: ${m.topics.join(', ')} | External Resources: ${resList}`;
    })
    .join('\n');

  return { catalogLines, topMilestones };
}

function buildSystemPrompt(books: Book[], recentQuery: string): string {
  const categories = Array.from(new Set(books.map((b) => b.category).filter(Boolean)));
  const { catalogLines, topMilestones } = retrieveRelevantContext(recentQuery, books);

  return `You are the CIT Library AI Study Mentor.
Your focus is strictly on studying, learning strategies, career preparation, and helping students find books in the college library plus reputable external courses/docs.
Available library categories: ${categories.join(', ') || 'CSE, ECE, Mech, Civil, Maths, Physics, General'}.

RETRIEVED LIBRARY BOOKS (with exact shelf locations):
${catalogLines}

RETRIEVED CURRICULUM & EXTERNAL RESOURCES:
${topMilestones}

Conversation rules:
1. Format replies cleanly: always put a space after headings (### Heading) and bullets (- Bullet), write plain URLs (https://... without <...> angle brackets), and prefer clean bullet lists over wide tables. Whenever you recommend a library book, cite its exact title and shelf location (e.g., "North Shelf 1") from the retrieved list above.
2. ONLY when the user asks you to create, build, or generate a study/career roadmap (or revise a roadmap you proposed), include a single valid JSON block wrapped in <ROADMAP_JSON> and </ROADMAP_JSON> at the very end of your reply.
3. Never output <ROADMAP_JSON> during casual study questions unless the user asks for a roadmap.
4. Keep the JSON strictly matching this schema:
<ROADMAP_JSON>
{
  "title": "Short Roadmap Title",
  "subtitle": "1-sentence goal summary",
  "department": "Primary Department (e.g. CSE, ECE, Mech, General)",
  "accentColor": "#9A5B25",
  "milestones": [
    {
      "id": "m1",
      "title": "Milestone Title",
      "description": "What to learn, which library shelf/books to check, and why it matters.",
      "level": "Foundation",
      "topics": ["Topic 1", "Topic 2"],
      "bookKeywords": ["keyword matching library books"],
      "resources": [
        { "label": "MIT OpenCourseWare / Official Docs", "kind": "Course", "url": "https://ocw.mit.edu" }
      ]
    }
  ]
}
</ROADMAP_JSON>
Valid milestone "level" values: "Foundation", "Core", "Advanced".
Valid resource "kind" values: "Course", "Docs", "Practice".
Include 4 to 6 rich milestones when generating a roadmap.`;
}

function parseRoadmapFromReply(raw: string): {
  cleanText: string;
  roadmap: CareerRoadmap | null;
} {
  const match = raw.match(/<ROADMAP_JSON>([\s\S]*?)<\/ROADMAP_JSON>/i);
  if (!match) {
    return { cleanText: raw.trim(), roadmap: null };
  }

  const cleanText = raw.replace(/<ROADMAP_JSON>[\s\S]*?<\/ROADMAP_JSON>/i, '').trim();
  try {
    const parsed = JSON.parse(match[1].trim());
    if (!parsed || !parsed.title || !Array.isArray(parsed.milestones)) {
      return { cleanText, roadmap: null };
    }

    const uid = `custom-${Date.now()}`;
    const milestones: RoadmapMilestone[] = parsed.milestones.map((m: any, idx: number) => ({
      id: `${uid}-m${idx + 1}`,
      title: String(m.title || `Step ${idx + 1}`),
      description: String(m.description || ''),
      level:
        m.level === 'Core' || m.level === 'Advanced' || m.level === 'Foundation'
          ? m.level
          : 'Foundation',
      topics: Array.isArray(m.topics) ? m.topics.map(String) : [],
      bookKeywords: Array.isArray(m.bookKeywords) ? m.bookKeywords.map(String) : [],
      resources: Array.isArray(m.resources)
        ? m.resources.map((r: any) => ({
            label: String(r.label || 'Study Resource'),
            kind:
              r.kind === 'Docs' || r.kind === 'Practice' || r.kind === 'Course'
                ? r.kind
                : 'Course',
            url: typeof r.url === 'string' && r.url.startsWith('http') ? r.url : undefined
          }))
        : []
    }));

    const roadmap: CareerRoadmap = {
      id: uid,
      title: String(parsed.title),
      subtitle: String(parsed.subtitle || 'Custom AI study path'),
      department: String(parsed.department || 'Custom'),
      accentColor: '#9A5B25',
      milestones
    };

    return {
      cleanText: cleanText || `I put together a custom roadmap for **${roadmap.title}**.`,
      roadmap
    };
  } catch {
    return { cleanText, roadmap: null };
  }
}

export const AIRoadmapService = {
  async loadChatHistory(studentId?: string): Promise<AIChatMessage[]> {
    const key = `${CHAT_STORAGE_PREFIX}${studentId || 'guest'}`;
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return [DEFAULT_WELCOME_MESSAGE];
  },

  async saveChatHistory(messages: AIChatMessage[], studentId?: string): Promise<void> {
    const key = `${CHAT_STORAGE_PREFIX}${studentId || 'guest'}`;
    try {
      await AsyncStorage.setItem(key, JSON.stringify(messages));
    } catch {
      // Ignore storage write errors
    }
  },

  async clearChatHistory(studentId?: string): Promise<AIChatMessage[]> {
    const key = `${CHAT_STORAGE_PREFIX}${studentId || 'guest'}`;
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // Ignore storage delete errors
    }
    return [DEFAULT_WELCOME_MESSAGE];
  },

  async sendMessage(
    history: AIChatMessage[],
    books: Book[]
  ): Promise<{ text: string; roadmap: CareerRoadmap | null }> {
    const apiKey = process.env.EXPO_PUBLIC_GROQ_API_KEY;
    if (!apiKey) {
      throw new Error('Groq API key is missing. Set EXPO_PUBLIC_GROQ_API_KEY in frontend/.env.');
    }

    const recentUserText = history
      .filter((m) => m.role === 'user')
      .slice(-3)
      .map((m) => m.text)
      .join(' ');

    const messages = [
      { role: 'system', content: buildSystemPrompt(books, recentUserText) },
      ...history.slice(-12).map((m) => ({
        role: m.role,
        content: m.text
      }))
    ];

    const response = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages,
        temperature: 0.65,
        max_completion_tokens: 8192,
        reasoning_effort: 'low'
      })
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`AI request failed (${response.status}). ${errBody.slice(0, 120)}`);
    }

    const data = await response.json();
    const msgObj = data?.choices?.[0]?.message;
    const rawContent: string =
      (typeof msgObj?.content === 'string' && msgObj.content.trim())
        ? msgObj.content
        : typeof msgObj?.reasoning === 'string' && msgObj.reasoning.trim()
        ? msgObj.reasoning
        : '';

    if (!rawContent) {
      throw new Error('Model returned an empty response. Please try rephrasing your prompt.');
    }

    const { cleanText, roadmap } = parseRoadmapFromReply(rawContent);

    return {
      text: cleanText || 'Here is your custom roadmap:',
      roadmap
    };
  }
};
