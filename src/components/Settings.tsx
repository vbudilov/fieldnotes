import { useState, useEffect } from "react";
import "./Settings.css";

export type AIModel = "chatgpt" | "claude" | "grok";
export type StorageBackend = "local" | "postgres";
export type ApiAccessMethod = "direct" | "bedrock";

export interface PostgresConfig {
  connectionString: string;
}

export interface BedrockConfig {
  apiKey: string;
  region: string;
  modelId: string;
}

export interface ModelConfig {
  accessMethod: ApiAccessMethod;
  directApiKey: string;
  bedrock: BedrockConfig;
}

export interface AISettings {
  selectedModel: AIModel;
  chatgpt: ModelConfig;
  claude: ModelConfig;
  grok: ModelConfig;
}

export interface CRMConfig {
  provider: "none" | "hubspot" | "salesforce";
  hubspot: { apiKey: string };
  salesforce: { instanceUrl: string; accessToken: string };
}

export interface AppSettings {
  ai: AISettings;
  storage: StorageBackend;
  postgres: PostgresConfig;
  theme: "dark" | "light";
  crm: CRMConfig;
}

interface SettingsProps {
  settings: AppSettings;
  onSave: (settings: AppSettings) => void;
  onClose: () => void;
  connectionStatus: "disconnected" | "connecting" | "connected" | "error";
  onTestConnection: (config: PostgresConfig) => void;
}

export const BEDROCK_MODELS = {
  claude: [
    { name: "Claude Opus 4.8 (global)", id: "global.anthropic.claude-opus-4-8" },
    { name: "Claude Sonnet 4.6 (global)", id: "global.anthropic.claude-sonnet-4-6" },
    { name: "Claude Sonnet 4.6", id: "anthropic.claude-sonnet-4-6" },
    { name: "Claude Opus 4.6", id: "anthropic.claude-opus-4-6-v1" },
  ],
  chatgpt: [
    { name: "OpenAI GPT OSS 120B", id: "openai.gpt-oss-120b-1:0" },
    { name: "OpenAI GPT OSS 20B", id: "openai.gpt-oss-20b-1:0" },
  ],
} as const;

function Settings({ settings, onSave, onClose, connectionStatus, onTestConnection }: SettingsProps) {
  const [local, setLocal] = useState<AppSettings>(settings);
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});
  const [showConnStr, setShowConnStr] = useState(false);
  const [testing, setTesting] = useState<Record<AIModel, boolean>>({ chatgpt: false, claude: false, grok: false });
  const [testResults, setTestResults] = useState<Record<AIModel, { status: "success" | "error" | null; message: string }>>({
    chatgpt: { status: null, message: "" },
    claude: { status: null, message: "" },
    grok: { status: null, message: "" },
  });

  useEffect(() => { setLocal(settings); }, [settings]);

  const set = (patch: Partial<AppSettings>) => setLocal((p) => ({ ...p, ...patch }));

  const setModel = (model: AIModel) => set({ ai: { ...local.ai, selectedModel: model } });
  const setAccess = (model: AIModel, method: ApiAccessMethod) =>
    set({ ai: { ...local.ai, [model]: { ...local.ai[model], accessMethod: method } } });
  const setDirectKey = (model: AIModel, value: string) =>
    set({ ai: { ...local.ai, [model]: { ...local.ai[model], directApiKey: value } } });
  const setBedrock = (model: AIModel, field: keyof BedrockConfig, value: string) =>
    set({ ai: { ...local.ai, [model]: { ...local.ai[model], bedrock: { ...local.ai[model].bedrock, [field]: value } } } });

  const setCRM = (field: keyof CRMConfig | string, value: string) => {
    if (field === "provider") {
      set({ crm: { ...local.crm, provider: value as CRMConfig["provider"] } });
    } else if (field === "hubspot.apiKey") {
      set({ crm: { ...local.crm, hubspot: { ...local.crm.hubspot, apiKey: value } } });
    } else if (field === "salesforce.instanceUrl") {
      set({ crm: { ...local.crm, salesforce: { ...local.crm.salesforce, instanceUrl: value } } });
    } else if (field === "salesforce.accessToken") {
      set({ crm: { ...local.crm, salesforce: { ...local.crm.salesforce, accessToken: value } } });
    }
  };

  const handleTestAI = async (modelId: AIModel) => {
    setTesting((p) => ({ ...p, [modelId]: true }));
    setTestResults((p) => ({ ...p, [modelId]: { status: null, message: "" } }));
    try {
      const { analyzeNote } = await import("../services/ai");
      await analyzeNote("Test message.", { ...local, ai: { ...local.ai, selectedModel: modelId } });
      setTestResults((p) => ({ ...p, [modelId]: { status: "success", message: "✅ Connection successful!" } }));
    } catch (err) {
      setTestResults((p) => ({ ...p, [modelId]: { status: "error", message: `❌ ${err instanceof Error ? err.message : String(err)}` } }));
    } finally {
      setTesting((p) => ({ ...p, [modelId]: false }));
    }
  };

  const statusIcon = { connected: "🟢", connecting: "🟡", error: "🔴", disconnected: "⚪" }[connectionStatus];
  const statusText = { connected: "Connected", connecting: "Connecting…", error: "Connection failed", disconnected: "Not connected" }[connectionStatus];

  const models: { id: AIModel; name: string; description: string }[] = [
    { id: "chatgpt", name: "OpenAI", description: "OpenAI API directly, or GPT OSS through Amazon Bedrock" },
    { id: "claude", name: "Claude (Anthropic)", description: "Claude 4 Sonnet — nuanced reasoning and long-context analysis" },
    { id: "grok", name: "Grok (xAI)", description: "Grok 3 — real-time aware with broad knowledge" },
  ];

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <h2>⚙️ Settings</h2>
          <button className="settings-close-btn" onClick={onClose} aria-label="Close settings">×</button>
        </div>

        <div className="settings-content">
          {/* Theme */}
          <section className="settings-section">
            <h3>Appearance</h3>
            <div className="storage-options">
              <label className={`storage-option ${local.theme === "dark" ? "selected" : ""}`}>
                <input type="radio" name="theme" value="dark" checked={local.theme === "dark"} onChange={() => set({ theme: "dark" })} />
                <div className="storage-info">
                  <span className="storage-name">🌙 Dark</span>
                  <span className="storage-description">Dark theme (default)</span>
                </div>
              </label>
              <label className={`storage-option ${local.theme === "light" ? "selected" : ""}`}>
                <input type="radio" name="theme" value="light" checked={local.theme === "light"} onChange={() => set({ theme: "light" })} />
                <div className="storage-info">
                  <span className="storage-name">☀️ Light</span>
                  <span className="storage-description">Light theme</span>
                </div>
              </label>
            </div>
          </section>

          {/* Storage */}
          <section className="settings-section">
            <h3>Storage</h3>
            <p className="section-description">
              Local storage uses SQLite on disk. PostgreSQL enables cloud sync and will be used for semantic search later.
            </p>
            <div className="storage-options">
              <label className={`storage-option ${local.storage === "local" ? "selected" : ""}`}>
                <input type="radio" name="storage-backend" value="local" checked={local.storage === "local"} onChange={() => set({ storage: "local" })} />
                <div className="storage-info">
                  <span className="storage-name">💾 Local (SQLite)</span>
                  <span className="storage-description">Notes stored in SQLite on this machine</span>
                </div>
              </label>
              <label className={`storage-option ${local.storage === "postgres" ? "selected" : ""}`}>
                <input type="radio" name="storage-backend" value="postgres" checked={local.storage === "postgres"} onChange={() => set({ storage: "postgres" })} />
                <div className="storage-info">
                  <span className="storage-name">🐘 PostgreSQL</span>
                  <span className="storage-description">Hosted PostgreSQL — cloud sync across devices</span>
                </div>
              </label>
            </div>

            {local.storage === "postgres" && (
              <div className="mongodb-config">
                <div className="mongo-field">
                  <label className="mongo-label">Connection String</label>
                  <div className="api-key-field">
                    <input
                      type={showConnStr ? "text" : "password"}
                      value={local.postgres.connectionString}
                      onChange={(e) => set({ postgres: { connectionString: e.target.value } })}
                      placeholder="postgres://user:pass@host:5432/dbname"
                      aria-label="PostgreSQL connection string"
                    />
                    <button className="toggle-visibility-btn" onClick={() => setShowConnStr(!showConnStr)} type="button">
                      {showConnStr ? "🙈" : "👁️"}
                    </button>
                  </div>
                </div>
                <div className="mongo-status-row">
                  <span className="mongo-status">{statusIcon} {statusText}</span>
                  <button
                    className="test-connection-btn"
                    onClick={() => onTestConnection(local.postgres)}
                    disabled={!local.postgres.connectionString || connectionStatus === "connecting"}
                  >
                    {connectionStatus === "connecting" ? "Testing…" : "Test Connection"}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* CRM Integration */}
          <section className="settings-section">
            <h3>CRM Integration</h3>
            <p className="section-description">
              Push note summaries and action items directly to your CRM after each meeting.
            </p>
            <div className="storage-options">
              <label className={`storage-option ${local.crm.provider === "none" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="crm-provider"
                  value="none"
                  checked={local.crm.provider === "none"}
                  onChange={() => setCRM("provider", "none")}
                />
                <div className="storage-info">
                  <span className="storage-name">None</span>
                  <span className="storage-description">No CRM integration</span>
                </div>
              </label>
              <label className={`storage-option ${local.crm.provider === "hubspot" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="crm-provider"
                  value="hubspot"
                  checked={local.crm.provider === "hubspot"}
                  onChange={() => setCRM("provider", "hubspot")}
                />
                <div className="storage-info">
                  <span className="storage-name">HubSpot</span>
                  <span className="storage-description">Push notes to HubSpot CRM via private app API key</span>
                </div>
              </label>
              <label className={`storage-option ${local.crm.provider === "salesforce" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="crm-provider"
                  value="salesforce"
                  checked={local.crm.provider === "salesforce"}
                  onChange={() => setCRM("provider", "salesforce")}
                />
                <div className="storage-info">
                  <span className="storage-name">Salesforce</span>
                  <span className="storage-description">Push notes to Salesforce as completed Tasks</span>
                </div>
              </label>
            </div>

            {local.crm.provider === "hubspot" && (
              <div className="mongodb-config">
                <div className="mongo-field">
                  <label className="mongo-label">HubSpot API Key</label>
                  <div className="api-key-field">
                    <input
                      type={showKeys["hubspot-apiKey"] ? "text" : "password"}
                      value={local.crm.hubspot.apiKey}
                      onChange={(e) => setCRM("hubspot.apiKey", e.target.value)}
                      placeholder="pat-na1-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      aria-label="HubSpot API key"
                    />
                    <button
                      className="toggle-visibility-btn"
                      onClick={() => setShowKeys((p) => ({ ...p, "hubspot-apiKey": !p["hubspot-apiKey"] }))}
                      type="button"
                    >
                      {showKeys["hubspot-apiKey"] ? "🙈" : "👁️"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {local.crm.provider === "salesforce" && (
              <div className="mongodb-config">
                <div className="mongo-field">
                  <label className="mongo-label">Instance URL</label>
                  <input
                    type="text"
                    value={local.crm.salesforce.instanceUrl}
                    onChange={(e) => setCRM("salesforce.instanceUrl", e.target.value)}
                    placeholder="https://yourorg.my.salesforce.com"
                    aria-label="Salesforce instance URL"
                  />
                </div>
                <div className="mongo-field">
                  <label className="mongo-label">Access Token</label>
                  <div className="api-key-field">
                    <input
                      type={showKeys["salesforce-accessToken"] ? "text" : "password"}
                      value={local.crm.salesforce.accessToken}
                      onChange={(e) => setCRM("salesforce.accessToken", e.target.value)}
                      placeholder="00D…"
                      aria-label="Salesforce access token"
                    />
                    <button
                      className="toggle-visibility-btn"
                      onClick={() => setShowKeys((p) => ({ ...p, "salesforce-accessToken": !p["salesforce-accessToken"] }))}
                      type="button"
                    >
                      {showKeys["salesforce-accessToken"] ? "🙈" : "👁️"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* AI Models */}
          <section className="settings-section">
            <h3>AI Model for Analysis</h3>
            <p className="section-description">
              Select which AI model to use for note analysis, suggestions, and entity extraction.
            </p>
            <div className="model-options">
              {models.map((model) => {
                const cfg = local.ai[model.id];
                return (
                  <div key={model.id} className={`model-option ${local.ai.selectedModel === model.id ? "selected" : ""}`}>
                    <div className="model-radio-row">
                      <input type="radio" name="ai-model" value={model.id} checked={local.ai.selectedModel === model.id} onChange={() => setModel(model.id)} />
                      <div className="model-info" onClick={() => setModel(model.id)} style={{ cursor: "pointer" }}>
                        <span className="model-name">{model.name}</span>
                        <span className="model-description">{model.description}</span>
                      </div>
                    </div>

                    <div className="access-method-toggle">
                      <button type="button" className={`access-method-btn ${cfg.accessMethod === "direct" ? "active" : ""}`} onClick={() => setAccess(model.id, "direct")}>
                        🔑 Direct API
                      </button>
                      {model.id !== "grok" && (
                        <button type="button" className={`access-method-btn ${cfg.accessMethod === "bedrock" ? "active" : ""}`} onClick={() => setAccess(model.id, "bedrock")}>
                          ☁️ AWS Bedrock
                        </button>
                      )}
                    </div>

                    {cfg.accessMethod === "direct" && (
                      <div className="api-key-input">
                        <label className="api-key-label">API Key</label>
                        <div className="api-key-field">
                          <input
                            type={showKeys[`${model.id}-direct`] ? "text" : "password"}
                            value={cfg.directApiKey}
                            onChange={(e) => setDirectKey(model.id, e.target.value)}
                            placeholder={`Enter ${model.name} API key…`}
                          />
                          <button className="toggle-visibility-btn" onClick={() => setShowKeys((p) => ({ ...p, [`${model.id}-direct`]: !p[`${model.id}-direct`] }))} type="button">
                            {showKeys[`${model.id}-direct`] ? "🙈" : "👁️"}
                          </button>
                        </div>
                      </div>
                    )}

                    {cfg.accessMethod === "bedrock" && (
                      <div className="bedrock-config">
                        <div className="bedrock-field">
                          <label className="api-key-label">Authentication</label>
                          <div className="api-key-field">
                            <input
                              type={showKeys[`${model.id}-bedrock`] ? "text" : "password"}
                              value={cfg.bedrock.apiKey}
                              onChange={(e) => setBedrock(model.id, "apiKey", e.target.value)}
                              placeholder="Amazon Bedrock API key"
                            />
                            <button className="toggle-visibility-btn" onClick={() => setShowKeys((p) => ({ ...p, [`${model.id}-bedrock`]: !p[`${model.id}-bedrock`] }))} type="button">
                              {showKeys[`${model.id}-bedrock`] ? "🙈" : "👁️"}
                            </button>
                          </div>
                        </div>
                        <div className="bedrock-field">
                          <label className="api-key-label">Region</label>
                          <input type="text" value={cfg.bedrock.region} onChange={(e) => setBedrock(model.id, "region", e.target.value)} placeholder="us-east-1" />
                        </div>
                        <div className="bedrock-field">
                          <label className="api-key-label">Model</label>
                          {BEDROCK_MODELS[model.id as keyof typeof BEDROCK_MODELS] && (
                            <select
                              className="bedrock-model-dropdown"
                              value={cfg.bedrock.modelId}
                              onChange={(e) => setBedrock(model.id, "modelId", e.target.value === "custom" ? "" : e.target.value)}
                            >
                              <option value="">Select a model…</option>
                              {BEDROCK_MODELS[model.id as keyof typeof BEDROCK_MODELS].map((m) => (
                                <option key={m.id} value={m.id}>{m.name} — {m.id}</option>
                              ))}
                              <option value="custom">Custom Model ID…</option>
                            </select>
                          )}
                          {(!cfg.bedrock.modelId || (BEDROCK_MODELS[model.id as keyof typeof BEDROCK_MODELS] && !BEDROCK_MODELS[model.id as keyof typeof BEDROCK_MODELS].some((m) => m.id === cfg.bedrock.modelId))) && (
                            <input
                              type="text"
                              value={cfg.bedrock.modelId}
                              onChange={(e) => setBedrock(model.id, "modelId", e.target.value)}
                              placeholder="Enter custom model ID"
                              style={{ marginTop: "8px" }}
                            />
                          )}
                        </div>
                      </div>
                    )}

                    <div className="test-connection-section">
                      <button
                        type="button"
                        className="test-connection-btn"
                        onClick={() => handleTestAI(model.id)}
                        disabled={testing[model.id] || (cfg.accessMethod === "direct" && !cfg.directApiKey) || (cfg.accessMethod === "bedrock" && (!cfg.bedrock.apiKey || !cfg.bedrock.region || !cfg.bedrock.modelId))}
                      >
                        {testing[model.id] ? "Testing…" : "Test Connection"}
                      </button>
                      {testResults[model.id].status && (
                        <div className={`test-result ${testResults[model.id].status}`}>{testResults[model.id].message}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="settings-footer">
          <button className="settings-btn cancel" onClick={onClose}>Cancel</button>
          <button className="settings-btn save" onClick={() => { onSave(local); onClose(); }}>Save Settings</button>
        </div>
      </div>
    </div>
  );
}

export default Settings;
