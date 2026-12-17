export type IntelligenceMode = 'auto' | 'council' | 'compare' | 'manual';

export type PersonaPresetId = 'general' | 'architect' | 'image_generation' | 'image_pro' | 'researcher';

export type GlassAccentId = 'indigo' | 'cyan' | 'emerald' | 'rose';

export type TagColorId = 'indigo' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet';

export interface TagItem {
  id: string;
  label: string;
  color: TagColorId;
}

export interface CustomInstructionsSettings {
  content: string;
  enabled: boolean;
  updatedAt: number;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  type: 'image' | 'document';
  dataUrl?: string;
  textContent?: string;
  size: number;
}

export interface Citation {
  title: string;
  url: string;
  snippet?: string;
}

export interface CouncilDraft {
  modelId: string;
  modelLabel: string;
  provider: string;
  text: string;
  latencyMs: number;
  status: 'fulfilled' | 'rejected';
  error?: string;
}

export interface CompareResult {
  modelId: string;
  modelLabel: string;
  provider: string;
  text: string;
  latencyMs: number;
  citations?: Citation[];
  error?: string | null;
}

export type FinancialToolAction = 'generate' | 'validate-card' | 'bin' | 'validate-iban';

export interface FinancialToolResultPayload {
  action: FinancialToolAction;
  format?: 'json' | 'xml' | 'csv';
  query?: Record<string, string | number>;
  data: Record<string, unknown>;
  rawText?: string;
}

export interface ChatMessage {
  id: string;
  chatId?: string;
  userId?: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  updatedAt?: number;
  attachments?: Attachment[];
  modelId?: string;
  modelLabel?: string;
  provider?: string;
  routeReason?: string;
  fallbackUsed?: boolean;
  citations?: Citation[];
  searchProvider?: string | null;
  tavilyUsed?: boolean;
  latencyMs?: number;
  councilDrafts?: CouncilDraft[];
  compareResults?: CompareResult[];
  imageUrl?: string;
  imagePrompt?: string;
  financialToolResult?: FinancialToolResultPayload;
  followUps?: string[];
  error?: string;
  tags?: TagItem[];
  bookmarked?: boolean;
}

export interface ChatThread {
  id: string;
  userId: string;
  title: string;
  messages: ChatMessage[];
  messageCount?: number;
  bookmarkCount?: number;
  lastMessagePreview?: string;
  messagesLoaded?: boolean;
  pinned?: boolean;
  tags?: TagItem[];
  createdAt: number;
  updatedAt: number;
}

export type MemoryCategory = 'preference' | 'project' | 'fact' | 'instruction';

export interface MemoryItem {
  id: string;
  userId: string;
  content: string;
  category: MemoryCategory;
  source: 'auto' | 'manual';
  createdAt: number;
  updatedAt: number;
}

export type TemplateCategory = 'general' | 'coding' | 'research' | 'writing';

export interface PromptTemplate {
  id: string;
  userId: string;
  title: string;
  content: string;
  category: TemplateCategory;
  tags?: TagItem[];
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceBackup {
  version: number;
  exportedAt: string;
  app: string;
  chats: ChatThread[];
  memories: MemoryItem[];
  templates?: PromptTemplate[];
  customInstructions?: {
    content: string;
    enabled: boolean;
  };
}

export interface HealthStatus {
  ok: boolean;
  keys: {
    GEMINI_API_KEY: boolean;
    GROQ_API_KEY: boolean;
    OPENROUTER_API_KEY: boolean;
    CLOUDFLARE_API_KEY: boolean;
    CLOUDFLARE_ACCOUNT_ID: boolean;
    TAVILY_API_KEY: boolean;
    CCARD_API_TOKEN?: boolean;
  };
  providers: {
    gemini: boolean;
    groq: boolean;
    openrouter: boolean;
    cloudflare: boolean;
    tavily: boolean;
    financialTools?: boolean;
  };
  timestamp: string;
}
