import { AppSettings } from "../components/Settings";

export interface AIInsight {
  type: "question" | "topic" | "action" | "concern";
  icon: string;
  title: string;
  description: string;
  priority: "high" | "medium" | "low";
  // Text reference - which part of the note this relates to
  textReference?: {
    text: string; // The actual text snippet this refers to
    startIndex: number; // Character position in the full note
    endIndex: number;
  };
}

export interface SuggestedQuestion {
  question: string;
  relatedText?: string; // The text snippet this question relates to
}

export interface ExtractedEntity {
  type: "person" | "topic" | "project" | "concern" | "team";
  name: string;
  context: string;
}

export interface AIAnalysis {
  insights: AIInsight[];
  suggestedQuestions: SuggestedQuestion[];
  keyTopics: string[];
  sentiment: "positive" | "neutral" | "negative" | "mixed";
  entities: ExtractedEntity[];
  gaps?: Array<{ topic: string; why: string }>;
}

export type QuickActionType = "email" | "actions" | "summary";

/**
 * Analyze note content using the configured AI model
 */
export async function analyzeNote(
  content: string,
  settings: AppSettings
): Promise<AIAnalysis> {
  const selectedModel = settings.ai.selectedModel;
  const modelConfig = settings.ai[selectedModel];

  if (!modelConfig) {
    throw new Error(`Model ${selectedModel} not configured`);
  }

  // Check if we have the necessary credentials
  if (modelConfig.accessMethod === "direct" && !modelConfig.directApiKey) {
    throw new Error(`Direct API key not configured for ${selectedModel}`);
  }

  if (
    modelConfig.accessMethod === "bedrock" &&
    (!modelConfig.bedrock.apiKey || !modelConfig.bedrock.region || !modelConfig.bedrock.modelId)
  ) {
    throw new Error(`Bedrock configuration incomplete for ${selectedModel}`);
  }

  // Build the analysis prompt
  const prompt = buildAnalysisPrompt(content);

  try {
    let response: string;

    if (modelConfig.accessMethod === "direct") {
      response = await callDirectAPI(selectedModel, modelConfig.directApiKey, prompt);
    } else {
      response = await callBedrockAPI(
        selectedModel,
        modelConfig.bedrock.apiKey,
        modelConfig.bedrock.region,
        modelConfig.bedrock.modelId,
        prompt
      );
    }

    return parseAIResponse(response, content);
  } catch (error) {
    console.error("AI analysis failed:", error);
    throw error;
  }
}

/**
 * Call AI with a quick action prompt and return the raw text response
 */
export async function callQuickAction(
  action: QuickActionType,
  noteContent: string,
  settings: AppSettings
): Promise<string> {
  const selectedModel = settings.ai.selectedModel;
  const modelConfig = settings.ai[selectedModel];

  if (!modelConfig) {
    throw new Error(`Model ${selectedModel} not configured`);
  }

  if (modelConfig.accessMethod === "direct" && !modelConfig.directApiKey) {
    throw new Error(`Direct API key not configured for ${selectedModel}`);
  }

  if (
    modelConfig.accessMethod === "bedrock" &&
    (!modelConfig.bedrock.apiKey || !modelConfig.bedrock.region || !modelConfig.bedrock.modelId)
  ) {
    throw new Error(`Bedrock configuration incomplete for ${selectedModel}`);
  }

  const prompt = buildQuickActionPrompt(action, noteContent);

  try {
    let response: string;

    if (modelConfig.accessMethod === "direct") {
      response = await callDirectAPI(selectedModel, modelConfig.directApiKey, prompt);
    } else {
      response = await callBedrockAPI(
        selectedModel,
        modelConfig.bedrock.apiKey,
        modelConfig.bedrock.region,
        modelConfig.bedrock.modelId,
        prompt
      );
    }

    return response.trim();
  } catch (error) {
    console.error("Quick action failed:", error);
    throw error;
  }
}

function buildQuickActionPrompt(action: QuickActionType, content: string): string {
  switch (action) {
    case "email":
      return `You are a sales engineer's assistant. Based on these meeting notes, draft a concise professional follow-up email. Include a thank you, 2-3 key discussion points, and clear next steps. Notes:\n\n${content}\n\nReturn ONLY the email text.`;
    case "actions":
      return `Extract all action items from these meeting notes. Format as a numbered list. Each item: [Owner if mentioned] Description [by Date if mentioned]. Notes:\n\n${content}\n\nReturn ONLY the numbered list.`;
    case "summary":
      return `Summarize these meeting notes in 4-6 concise bullet points covering: attendees/context, key topics discussed, decisions made, open questions, next steps. Notes:\n\n${content}\n\nReturn ONLY the bullet points.`;
  }
}

/**
 * Find the text reference in the original content
 */
function findTextReference(
  content: string,
  searchText: string
): { text: string; startIndex: number; endIndex: number } | undefined {
  // Normalize whitespace for better matching
  const normalizedContent = content.replace(/\s+/g, " ");
  const normalizedSearch = searchText.replace(/\s+/g, " ");

  const index = normalizedContent.toLowerCase().indexOf(normalizedSearch.toLowerCase());

  if (index !== -1) {
    // Map back to original content positions
    const startIndex = mapNormalizedToOriginal(content, index);
    const endIndex = mapNormalizedToOriginal(content, index + normalizedSearch.length);

    return {
      text: content.substring(startIndex, endIndex),
      startIndex,
      endIndex,
    };
  }

  // If exact match not found, try fuzzy matching
  const words = normalizedSearch.split(" ");
  if (words.length > 3) {
    // Try matching first few words
    const partialSearch = words.slice(0, Math.min(5, words.length)).join(" ");
    const partialIndex = normalizedContent.toLowerCase().indexOf(partialSearch.toLowerCase());

    if (partialIndex !== -1) {
      const startIndex = mapNormalizedToOriginal(content, partialIndex);
      const endIndex = Math.min(startIndex + 100, content.length); // Cap at 100 chars

      return {
        text: content.substring(startIndex, endIndex),
        startIndex,
        endIndex,
      };
    }
  }

  return undefined;
}

/**
 * Map normalized index back to original content index
 */
function mapNormalizedToOriginal(original: string, normalizedIndex: number): number {
  let normalizedCount = 0;
  let lastWasSpace = false;

  for (let i = 0; i < original.length; i++) {
    const char = original[i];
    const isSpace = /\s/.test(char);

    if (isSpace) {
      if (!lastWasSpace) {
        normalizedCount++;
        lastWasSpace = true;
      }
    } else {
      normalizedCount++;
      lastWasSpace = false;
    }

    if (normalizedCount >= normalizedIndex) {
      return i;
    }
  }

  return original.length;
}

function buildAnalysisPrompt(content: string): string {
  return `You are an AI assistant helping a sales engineer analyze meeting notes. Be concise.

Note:
${content}

Return ONLY valid JSON (no markdown, no preamble). Max 5 insights, 3 questions, 5 entities, 5 topics. Keep descriptions under 20 words each. Also identify up to 3 important sales topics not discussed (e.g. timeline, budget owner, approval process, competitors, success metrics, implementation plan).

{"insights":[{"type":"action|concern|topic|question","title":"short title","description":"under 20 words","priority":"high|medium|low","relatedText":"5-10 word quote"}],"suggestedQuestions":[{"question":"question text","relatedText":"5-10 word quote"}],"keyTopics":["topic"],"sentiment":"positive|neutral|negative|mixed","entities":[{"type":"person|topic|project|concern|team","name":"name","context":"one sentence"}],"gaps":[{"topic":"topic name","why":"one sentence why it matters"}]}`;
}

async function callDirectAPI(
  provider: string,
  apiKey: string,
  prompt: string
): Promise<string> {
  let endpoint: string;
  let headers: Record<string, string>;
  let body: any;

  if (provider === "claude") {
    endpoint = "https://api.anthropic.com/v1/messages";
    headers = {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    };
    body = {
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 4000,
      messages: [{ role: "user", content: prompt }],
    };
  } else if (provider === "chatgpt") {
    endpoint = "https://api.openai.com/v1/chat/completions";
    headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    body = {
      model: "gpt-4o",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 4000,
    };
  } else if (provider === "grok") {
    endpoint = "https://api.x.ai/v1/chat/completions";
    headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    body = {
      model: "grok-2-latest",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 4000,
    };
  } else {
    throw new Error(`Unknown provider: ${provider}`);
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API request failed: ${response.status} ${errorText}`);
  }

  const data = await response.json();

  // Extract the response text based on provider
  if (provider === "claude") {
    return data.content[0].text;
  } else if (provider === "chatgpt" || provider === "grok") {
    return data.choices[0].message.content;
  }

  throw new Error("Unexpected response format");
}

async function callBedrockAPI(
  _provider: string,
  apiKey: string,
  region: string,
  modelId: string,
  prompt: string
): Promise<string> {
  const { invoke } = await import("@tauri-apps/api/core");

  const response = await invoke<string>("invoke_bedrock_model", {
    apiKey: apiKey.trim(),
    region,
    modelId,
    prompt,
  });

  return response;
}

function parseAIResponse(response: string, originalContent: string): AIAnalysis {
  // Strip markdown code fences
  let text = response.replace(/^```(?:json)?\s*/im, "").replace(/```\s*$/m, "").trim();

  // Extract outermost JSON object (handles preamble text before the JSON)
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`AI response did not contain JSON.\nResponse preview: ${text.slice(0, 300)}`);
  }

  let parsed: any;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch (e) {
    throw new Error(`AI response JSON was malformed: ${(e as Error).message}\nResponse preview: ${text.slice(start, start + 300)}`);
  }

  const insightsWithIcons = (parsed.insights || []).map((insight: any) => {
    const textReference = insight.relatedText
      ? findTextReference(originalContent, insight.relatedText)
      : undefined;
    return {
      ...insight,
      icon: getIconForType(insight.type),
      textReference,
    };
  });

  const processedQuestions = (parsed.suggestedQuestions || []).map((q: any) =>
    typeof q === "string" ? { question: q } : q
  );

  return {
    insights: insightsWithIcons,
    suggestedQuestions: processedQuestions,
    keyTopics: parsed.keyTopics || [],
    sentiment: parsed.sentiment || "neutral",
    entities: parsed.entities || [],
    gaps: parsed.gaps || [],
  };
}

function getIconForType(type: string): string {
  switch (type) {
    case "question":
      return "❓";
    case "topic":
      return "💡";
    case "action":
      return "✅";
    case "concern":
      return "⚠️";
    default:
      return "📝";
  }
}
