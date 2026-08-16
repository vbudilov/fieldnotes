use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteDocument {
    pub id: String,
    pub title: String,
    pub content: String,
    pub created_at: String, // ISO 8601
    pub updated_at: String, // ISO 8601
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeNodeDocument {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub node_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<TreeNodeDocument>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotesStore {
    pub notes: Vec<NoteDocument>,
    pub tree: Vec<TreeNodeDocument>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityDocument {
    pub id: String,
    pub name: String,
    pub entity_type: String, // "person" | "topic" | "project" | "concern" | "team"
    pub context: String,
    pub note_id: String,
    pub note_title: String,
    pub created_at: String, // ISO 8601
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostgresConfig {
    pub connection_string: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BedrockConfig {
    pub api_key: String,
    pub region: String,
    pub model_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelConfig {
    pub access_method: String,
    pub direct_api_key: String,
    pub bedrock: BedrockConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AISettings {
    pub selected_model: String,
    pub chatgpt: ModelConfig,
    pub claude: ModelConfig,
    pub grok: ModelConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HubSpotConfig {
    pub api_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SalesforceConfig {
    pub instance_url: String,
    pub access_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CRMConfig {
    pub provider: String, // "none" | "hubspot" | "salesforce"
    pub hubspot: Option<HubSpotConfig>,
    pub salesforce: Option<SalesforceConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteMetadata {
    pub note_id: String,
    pub sentiment: String,
    pub updated_at: String,
    pub note_label: String, // note title for display in sparkline
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub storage_backend: String, // "local" or "postgres"
    pub postgres: Option<PostgresConfig>,
    pub ai: Option<AISettings>,
    pub theme: Option<String>, // "dark" | "light"
    pub crm: Option<CRMConfig>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            storage_backend: "local".to_string(),
            postgres: None,
            ai: None,
            theme: None,
            crm: None,
        }
    }
}
