import { useState, useEffect, useRef, useCallback } from "react";
import { Note } from "../App";
import { AppSettings } from "./Settings";
import { analyzeNote, AIAnalysis, callQuickAction, QuickActionType } from "../services/ai";
import { EntityDoc } from "../services/storage";
import "./RightPanel.css";

interface RightPanelProps {
  note: Note;
  settings: AppSettings;
  onHighlightText?: (startIndex: number, endIndex: number) => void;
  onEntitiesExtracted?: (entities: EntityDoc[]) => void;
  sentimentHistory?: Array<{ label: string; sentiment: string }>;
}

// AIAnalysis already includes gaps and sentiment from ai.ts
type ExtendedAIAnalysis = AIAnalysis;

interface FallbackSuggestion {
  type: string;
  icon: string;
  title: string;
  description: string;
  priority?: string;
  textReference?: { startIndex: number; endIndex: number; text: string };
}

type Tab = "insights" | "questions" | "gaps";
type QuickActionId = "email" | "actions" | "summary" | "search";

const QUICK_ACTIONS: Array<{ label: string; icon: React.ReactNode; actionId: QuickActionId }> = [
  {
    label: "Draft Follow-up Email",
    actionId: "email",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
      </svg>
    ),
  },
  {
    label: "Extract Action Items",
    actionId: "actions",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    ),
  },
  {
    label: "Generate Summary",
    actionId: "summary",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><line x1="10" y1="9" x2="8" y2="9" />
      </svg>
    ),
  },
  {
    label: "Find Related Notes",
    actionId: "search",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    ),
  },
];

const ACTION_LABELS: Record<"email" | "actions" | "summary", string> = {
  email: "Draft Follow-up Email",
  actions: "Extract Action Items",
  summary: "Generate Summary",
};

// How many new words must be typed before triggering re-analysis
const DELTA_WORD_THRESHOLD = 10;

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function getSentimentInfo(sentiment: string): { label: string; color: string; bg: string } {
  switch (sentiment.toLowerCase()) {
    case "positive":
      return { label: "😊 Positive", color: "#a6e3a1", bg: "rgba(166, 227, 161, 0.15)" };
    case "negative":
      return { label: "😟 Negative", color: "#f38ba8", bg: "rgba(243, 139, 168, 0.15)" };
    case "mixed":
      return { label: "🔀 Mixed", color: "#f9e2af", bg: "rgba(249, 226, 175, 0.15)" };
    default:
      return { label: "😐 Neutral", color: "#89b4fa", bg: "rgba(137, 180, 250, 0.15)" };
  }
}

function sentimentToY(s: string): number {
  switch (s.toLowerCase()) {
    case "positive": return 10;
    case "mixed":    return 20;
    case "neutral":  return 30;
    case "negative": return 40;
    default:         return 30;
  }
}

function sentimentDotColor(s: string): string {
  switch (s.toLowerCase()) {
    case "positive": return "#a6e3a1";
    case "neutral":  return "#89b4fa";
    case "mixed":    return "#f9e2af";
    case "negative": return "#f38ba8";
    default:         return "#89b4fa";
  }
}

interface SparklineProps {
  history: Array<{ label: string; sentiment: string }>;
}

function SentimentSparkline({ history }: SparklineProps) {
  const points = history.slice(-8);
  const n = points.length;
  if (n < 2) return null;

  const vw = 200;
  const vh = 50;

  const coords = points.map((p, i) => ({
    x: n === 1 ? vw / 2 : (i / (n - 1)) * (vw - 16) + 8,
    y: sentimentToY(p.sentiment),
    sentiment: p.sentiment,
  }));

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");

  return (
    <div className="sentiment-sparkline">
      <svg width="100%" height="40" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="none">
        <polyline
          points={polylinePoints}
          fill="none"
          stroke="var(--panel-border)"
          strokeWidth="2"
        />
        {coords.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r="4" fill={sentimentDotColor(c.sentiment)} />
        ))}
      </svg>
      <div className="sparkline-label">Sentiment trend (last {n} meetings)</div>
    </div>
  );
}

function RightPanel({
  note,
  settings,
  onHighlightText,
  onEntitiesExtracted,
  sentimentHistory,
}: RightPanelProps) {
  const [analysis, setAnalysis] = useState<ExtendedAIAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedInsightIndex, setSelectedInsightIndex] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("insights");

  // Quick action state
  const [activeQuickAction, setActiveQuickAction] = useState<"email" | "actions" | "summary" | null>(null);
  const [quickActionResult, setQuickActionResult] = useState<string>("");
  const [quickActionLoading, setQuickActionLoading] = useState(false);
  const [quickActionError, setQuickActionError] = useState<string | null>(null);
  const [copiedResult, setCopiedResult] = useState(false);

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stable refs — never stale in the timer callback
  const settingsRef = useRef(settings);
  const noteRef = useRef(note);
  const onEntitiesRef = useRef(onEntitiesExtracted);
  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { noteRef.current = note; }, [note]);
  useEffect(() => { onEntitiesRef.current = onEntitiesExtracted; }, [onEntitiesExtracted]);

  const analysisTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track the content and word count at last analysis
  const lastAnalyzedContentRef = useRef<string>("");
  const lastAnalyzedWordCountRef = useRef<number>(0);
  // Track note id — reset state when switching notes
  const lastNoteIdRef = useRef<string>(note.id);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
    };
  }, []);

  const showToast = (message: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(message);
    toastTimeoutRef.current = setTimeout(() => setToastMessage(null), 3000);
  };

  const handleInsightClick = (index: number, textReference?: { startIndex: number; endIndex: number }) => {
    setSelectedInsightIndex(index);
    if (textReference && onHighlightText) {
      onHighlightText(textReference.startIndex, textReference.endIndex);
    }
  };

  const handleQuickAction = async (actionId: QuickActionId) => {
    if (actionId === "search") {
      showToast("Use the search box in the left panel to find related notes");
      return;
    }

    const content = note.content.trim();
    if (!content) {
      showToast("Add some content to your note first");
      return;
    }

    setActiveQuickAction(actionId as "email" | "actions" | "summary");
    setQuickActionLoading(true);
    setQuickActionError(null);
    setQuickActionResult("");
    setCopiedResult(false);

    try {
      const result = await callQuickAction(actionId as QuickActionType, content, settings);
      setQuickActionResult(result);
    } catch (err) {
      setQuickActionError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setQuickActionLoading(false);
    }
  };

  const handleCloseQuickAction = () => {
    setActiveQuickAction(null);
    setQuickActionResult("");
    setQuickActionError(null);
    setCopiedResult(false);
  };

  const handleCopyResult = async () => {
    try {
      await navigator.clipboard.writeText(quickActionResult);
      setCopiedResult(true);
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
      copiedTimeoutRef.current = setTimeout(() => setCopiedResult(false), 2000);
    } catch {
      // clipboard write failed silently
    }
  };

  const runAnalysis = useCallback(async (content: string) => {
    const currentSettings = settingsRef.current;
    const currentNote = noteRef.current;

    const prevContent = lastAnalyzedContentRef.current;
    lastAnalyzedContentRef.current = content;
    lastAnalyzedWordCountRef.current = countWords(content);
    setLoading(true);
    setError(null);

    try {
      // Delta: only new text appended since last analysis
      const delta = content.length > prevContent.length
        ? content.slice(prevContent.length).trim()
        : "";

      // Send full note always — delta context prepended when meaningful
      const payload = delta.length > 80 && prevContent.length > 0
        ? `Context from earlier in this note (already analyzed, do not re-analyze):\n---\n${prevContent}\n---\n\nNew content to analyze:\n${delta}`
        : content;

      const result = await analyzeNote(payload, currentSettings) as ExtendedAIAnalysis;
      setAnalysis(result);

      const cb = onEntitiesRef.current;
      if (cb && result.entities && result.entities.length > 0) {
        cb(result.entities.map((e, i) => ({
          id: `${currentNote.id}-${e.type}-${i}`,
          name: e.name,
          entityType: e.type,
          context: e.context || "",
          noteId: currentNote.id,
          noteTitle: currentNote.title,
          createdAt: new Date().toISOString(),
        })));
      }
    } catch (err) {
      console.error("Analysis error:", err);
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  }, []);

  // Reset when switching notes
  useEffect(() => {
    if (note.id !== lastNoteIdRef.current) {
      lastNoteIdRef.current = note.id;
      lastAnalyzedContentRef.current = "";
      lastAnalyzedWordCountRef.current = 0;
      setAnalysis(null);
      setError(null);
      if (analysisTimeoutRef.current) clearTimeout(analysisTimeoutRef.current);
    }
  }, [note.id]);

  // Smart debounced trigger — only on note.content changes, never on settings changes
  useEffect(() => {
    const content = note.content.trim();

    // Nothing to analyze
    if (!content) return;
    // Already analyzed this exact content
    if (content === lastAnalyzedContentRef.current) return;

    // Smart threshold: require DELTA_WORD_THRESHOLD new words before re-analyzing
    const currentWordCount = countWords(content);
    const wordDelta = currentWordCount - lastAnalyzedWordCountRef.current;

    // Always schedule a debounced check; the timer itself decides whether to fire
    if (analysisTimeoutRef.current) clearTimeout(analysisTimeoutRef.current);

    // Use a longer delay when below threshold (user still typing short bursts)
    const delay = wordDelta >= DELTA_WORD_THRESHOLD ? 2500 : 6000;

    analysisTimeoutRef.current = setTimeout(() => {
      const latestContent = noteRef.current.content.trim();
      const latestWordCount = countWords(latestContent);
      const latestDelta = latestWordCount - lastAnalyzedWordCountRef.current;

      // Final gate: must have meaningful new content
      if (latestContent && latestContent !== lastAnalyzedContentRef.current && latestDelta >= DELTA_WORD_THRESHOLD) {
        runAnalysis(latestContent);
      }
    }, delay);

    return () => {
      if (analysisTimeoutRef.current) clearTimeout(analysisTimeoutRef.current);
    };
  }, [note.content, runAnalysis]);

  // Fallback suggestions when no AI analysis available
  const fallbackSuggestions = ((): FallbackSuggestion[] => {
    const content = note.content.toLowerCase();
    const results: FallbackSuggestion[] = [];

    if (content.includes("next step") || content.includes("follow up") || content.includes("schedule")) {
      results.push({
        type: "action",
        icon: "✅",
        title: "Action Items Detected",
        description: "Found action items in your notes. Consider creating tasks or calendar events for follow-ups.",
      });
    }

    if (content.includes("pain point") || content.includes("challenge") || content.includes("problem") || content.includes("doesn't scale")) {
      results.push({
        type: "insight",
        icon: "💡",
        title: "Pain Points Identified",
        description: "Key pain points detected. Map these to your product's value propositions for the next meeting.",
      });
    }

    if (content.includes("pricing") || content.includes("cost") || content.includes("budget")) {
      results.push({
        type: "warning",
        icon: "⚠️",
        title: "Pricing Discussion",
        description: "Pricing mentioned. Ensure you have the latest pricing sheet and any applicable discounts ready.",
      });
    }

    if (content.includes("api") || content.includes("integration") || content.includes("security") || content.includes("soc2")) {
      results.push({
        type: "tip",
        icon: "🔧",
        title: "Technical Requirements",
        description: "Technical requirements noted. Consider involving a solutions architect for the next call.",
      });
    }

    if (content.includes("cto") || content.includes("vp") || content.includes("director") || content.includes("manager")) {
      results.push({
        type: "insight",
        icon: "👥",
        title: "Key Stakeholders",
        description: "Executive stakeholders identified. Tailor your messaging for decision-maker priorities.",
      });
    }

    if (content.includes("demo") || content.includes("presentation") || content.includes("showcase")) {
      results.push({
        type: "tip",
        icon: "🎯",
        title: "Demo Preparation",
        description: "Demo mentioned. Prepare a tailored demo environment focusing on their specific use cases.",
      });
    }

    if (results.length === 0) {
      results.push({
        type: "tip",
        icon: "✏️",
        title: "Getting Started",
        description: "Start adding notes from your meeting. AI will analyze content and provide real-time suggestions.",
      });
    }

    return results;
  })();

  const hasAIConfig = !!(
    settings.ai[settings.ai.selectedModel]?.directApiKey ||
    settings.ai[settings.ai.selectedModel]?.bedrock?.apiKey
  );
  const displayedInsights = analysis?.insights?.length
    ? analysis.insights
    : hasAIConfig
      ? []
      : fallbackSuggestions;
  const suggestedQuestions = analysis?.suggestedQuestions || [];
  const keyTopics = analysis?.keyTopics || [];
  const gaps = analysis?.gaps || [];

  const handleForceAnalyze = () => {
    const content = note.content.trim();
    if (!content || loading) return;
    // Reset last analyzed so runAnalysis sends the full note
    lastAnalyzedContentRef.current = "";
    lastAnalyzedWordCountRef.current = 0;
    runAnalysis(content);
  };

  const sentimentInfo = analysis?.sentiment ? getSentimentInfo(analysis.sentiment) : null;

  return (
    <div className="right-panel-content">
      {/* Quick action modal overlay */}
      {activeQuickAction !== null && (
        <div className="quick-action-overlay">
          <div className="qa-overlay-header">
            <span className="qa-overlay-title">{ACTION_LABELS[activeQuickAction]}</span>
            <button className="qa-close-btn" onClick={handleCloseQuickAction}>×</button>
          </div>
          <div className="qa-overlay-body">
            {quickActionLoading ? (
              <div className="analysis-status">
                <span className="status-icon">⏳</span>
                <span>Generating...</span>
              </div>
            ) : quickActionError ? (
              <div className="analysis-error">
                <span className="error-icon">⚠️</span>
                <span>{quickActionError}</span>
              </div>
            ) : (
              <pre className="qa-result">{quickActionResult}</pre>
            )}
          </div>
          {!quickActionLoading && !quickActionError && quickActionResult && (
            <div className="qa-overlay-footer">
              <button
                className={`qa-copy-btn${copiedResult ? " copied" : ""}`}
                onClick={handleCopyResult}
              >
                {copiedResult ? "Copied!" : "Copy"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Toast notification */}
      {toastMessage && (
        <div className="toast-notification">{toastMessage}</div>
      )}

      <div className="right-panel-header">
        <div className="header-top">
          <h2>🤖 AI Assistant</h2>
          <div className="header-actions">
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action.label}
                className="quick-action-icon-btn"
                title={action.label}
                onClick={() => handleQuickAction(action.actionId)}
              >
                {action.icon}
              </button>
            ))}
            {note.content.trim() && !loading && (
              <button
                className="reanalyze-btn"
                onClick={handleForceAnalyze}
                title="Re-analyze with AI"
              >
                &#x21bb;
              </button>
            )}
          </div>
        </div>
        <div className="tab-bar">
          <button
            className={`tab-btn ${activeTab === "insights" ? "active" : ""}`}
            onClick={() => setActiveTab("insights")}
          >
            💡 Insights
          </button>
          <button
            className={`tab-btn ${activeTab === "questions" ? "active" : ""}`}
            onClick={() => setActiveTab("questions")}
          >
            ❓ Questions
          </button>
          <button
            className={`tab-btn ${activeTab === "gaps" ? "active" : ""}`}
            onClick={() => setActiveTab("gaps")}
          >
            ⚡ Gaps
          </button>
        </div>

        {/* Sentiment badge — shown after analysis */}
        {sentimentInfo && (
          <div
            className="sentiment-badge"
            style={{ backgroundColor: sentimentInfo.bg, color: sentimentInfo.color }}
          >
            {sentimentInfo.label}
          </div>
        )}
      </div>

      <div className="right-panel-body">
        {loading && (
          <div className="ai-section">
            <div className="analysis-status">
              <span className="status-icon">⏳</span>
              <span>Analyzing your notes...</span>
            </div>
          </div>
        )}

        {error && (
          <div className="ai-section">
            <div className="analysis-error">
              <span className="error-icon">⚠️</span>
              <span>{error}</span>
              <p className="error-hint">Check your AI model configuration in Settings.</p>
            </div>
          </div>
        )}

        {activeTab === "insights" && (
          <>
            {keyTopics.length > 0 && (
              <div className="ai-section">
                <h3 className="section-title">Key Topics</h3>
                <div className="topics-list">
                  {keyTopics.map((topic, index) => (
                    <span key={index} className="topic-tag">
                      {topic}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="ai-section">
              <h3 className="section-title">Insights & Recommendations</h3>
              {displayedInsights.length === 0 && !loading && (
                <div className="empty-tab">
                  <p>{note.content.trim()
                    ? hasAIConfig
                      ? "No insights yet — keep writing or click ↻ to re-analyze."
                      : "Configure an AI model in Settings to get insights."
                    : "Start writing your note to get AI insights."
                  }</p>
                </div>
              )}
              <div className="suggestions-list">
                {displayedInsights.map((insight, index) => (
                  <div
                    key={index}
                    className={`suggestion-card ${insight.type} priority-${insight.priority || "medium"} ${
                      selectedInsightIndex === index ? "selected" : ""
                    } ${insight.textReference ? "has-reference" : ""}`}
                    onClick={() => handleInsightClick(index, insight.textReference)}
                    style={{ cursor: insight.textReference ? "pointer" : "default" }}
                  >
                    <div className="suggestion-header">
                      <span className="suggestion-icon">{insight.icon}</span>
                      <span className="suggestion-title">{insight.title}</span>
                      {insight.textReference && (
                        <span className="reference-indicator" title="Click to highlight in note">
                          📍
                        </span>
                      )}
                    </div>
                    <p className="suggestion-description">{insight.description}</p>
                    {insight.textReference && (
                      <div className="text-reference">
                        <span className="reference-label">Related to:</span>
                        <span className="reference-text">"{insight.textReference.text}"</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {sentimentHistory && sentimentHistory.length >= 2 && (
              <div className="ai-section">
                <SentimentSparkline history={sentimentHistory} />
              </div>
            )}
          </>
        )}

        {activeTab === "questions" && (
          <div className="ai-section">
            <h3 className="section-title">Follow-up Questions</h3>
            {suggestedQuestions.length > 0 ? (
              <ul className="questions-list">
                {suggestedQuestions.map((item, index) => {
                  const questionText = typeof item === "string" ? item : item.question;
                  const relatedText = typeof item === "object" && item.relatedText ? item.relatedText : null;

                  return (
                    <li key={index} className={`question-item ${relatedText ? "has-context" : ""}`}>
                      <div className="question-text">{questionText}</div>
                      {relatedText && (
                        <div className="question-context">
                          <span className="context-label">Context:</span>
                          <span className="context-text">"{relatedText}"</span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="empty-tab">
                <span className="empty-tab-icon">❓</span>
                <p>No follow-up questions yet. Add more content to your note to get AI-suggested questions.</p>
              </div>
            )}
          </div>
        )}

        {activeTab === "gaps" && (
          <div className="ai-section">
            <h3 className="section-title">Knowledge Gaps</h3>
            {gaps.length > 0 ? (
              <div className="gaps-list">
                {gaps.map((gap, index) => (
                  <div key={index} className="gap-card">
                    <div className="gap-topic">{gap.topic}</div>
                    <div className="gap-why">{gap.why}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-tab">
                <span className="empty-tab-icon">⚡</span>
                <p>{analysis
                  ? "No gaps detected"
                  : "Analyze your note to detect missing topics"
                }</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default RightPanel;
