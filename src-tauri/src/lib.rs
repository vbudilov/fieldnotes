mod storage;

use storage::models::{AppConfig, EntityDocument, NoteMetadata, NotesStore, PostgresConfig};
use storage::{local, postgres, sqlite};

// ─── Notes ────────────────────────────────────────────────────────────────────

#[tauri::command]
async fn load_notes() -> Result<NotesStore, String> {
    sqlite::migrate()?;
    let config = local::load_config()?;

    if config.storage_backend == "postgres" {
        if let Some(pg) = &config.postgres {
            match postgres::load_notes(pg).await {
                Ok(store) => return Ok(store),
                Err(e) => eprintln!("PostgreSQL load failed, falling back to SQLite: {}", e),
            }
        }
    }

    sqlite::load_notes()
}

#[tauri::command]
async fn save_notes(store: NotesStore) -> Result<(), String> {
    sqlite::migrate()?;
    // Always save locally first
    sqlite::save_notes(&store)?;

    let config = local::load_config()?;
    if config.storage_backend == "postgres" {
        if let Some(pg) = &config.postgres {
            if let Err(e) = postgres::migrate(pg).await {
                eprintln!("PostgreSQL migration failed: {}", e);
            }
            if let Err(e) = postgres::save_notes(pg, &store).await {
                // Log but don't fail — local SQLite backup is authoritative
                eprintln!("PostgreSQL sync failed (local SQLite saved): {}", e);
            }
        }
    }

    Ok(())
}

// ─── Search ───────────────────────────────────────────────────────────────────

#[tauri::command]
async fn search_notes(query: String, note_ids: Option<Vec<String>>) -> Result<Vec<sqlite::SearchResult>, String> {
    sqlite::migrate()?;
    sqlite::search_notes(&query, None, note_ids.as_deref())
}

// ─── Entities ─────────────────────────────────────────────────────────────────

#[tauri::command]
async fn upsert_entities(entities: Vec<EntityDocument>) -> Result<(), String> {
    sqlite::migrate()?;
    sqlite::upsert_entities(&entities)?;

    let config = local::load_config()?;
    if config.storage_backend == "postgres" {
        if let Some(pg) = &config.postgres {
            if let Err(e) = postgres::upsert_entities(pg, &entities).await {
                eprintln!("PostgreSQL entity upsert failed: {}", e);
            }
        }
    }

    Ok(())
}

#[tauri::command]
async fn delete_entities_for_note(note_id: String) -> Result<(), String> {
    sqlite::migrate()?;
    sqlite::delete_entities_for_note(&note_id)
}

#[tauri::command]
async fn query_entities(entity_type: Option<String>, prefix: Option<String>) -> Result<Vec<EntityDocument>, String> {
    sqlite::migrate()?;
    let config = local::load_config()?;

    if config.storage_backend == "postgres" {
        if let Some(pg) = &config.postgres {
            match postgres::query_entities(pg, entity_type.as_deref(), prefix.as_deref()).await {
                Ok(entities) => return Ok(entities),
                Err(e) => eprintln!("PostgreSQL entity query failed, falling back to SQLite: {}", e),
            }
        }
    }

    sqlite::query_entities(entity_type.as_deref(), prefix.as_deref())
}

// ─── Config ───────────────────────────────────────────────────────────────────

#[tauri::command]
fn load_config() -> Result<AppConfig, String> {
    local::load_config()
}

#[tauri::command]
fn save_config(config: AppConfig) -> Result<(), String> {
    local::save_config(&config)
}

#[tauri::command]
async fn test_postgres_connection(config: PostgresConfig) -> Result<(), String> {
    postgres::test_connection(&config).await
}

// ─── Bedrock ──────────────────────────────────────────────────────────────────

#[tauri::command]
async fn invoke_bedrock_model(
    api_key: String,
    region: String,
    model_id: String,
    prompt: String,
) -> Result<String, String> {
    let api_key = api_key.trim();
    let region = region.trim();
    let model_id = model_id.trim();

    if api_key.is_empty() || region.is_empty() || model_id.is_empty() {
        return Err("Bedrock API key, region, and model ID are required".to_string());
    }

    invoke_bedrock_with_api_key(api_key, region, model_id, &prompt).await
}

async fn invoke_bedrock_with_api_key(
    api_key: &str,
    region: &str,
    model_id: &str,
    prompt: &str,
) -> Result<String, String> {
    use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE};

    let request_body = serde_json::json!({
        "messages": [{ "role": "user", "content": [{ "text": prompt }] }],
        "inferenceConfig": { "maxTokens": 4000, "temperature": 0.2 }
    });

    let encoded = urlencoding::encode(model_id);
    let endpoint = format!(
        "https://bedrock-runtime.{}.amazonaws.com/model/{}/converse",
        region, encoded
    );

    let client = reqwest::Client::new();
    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&format!("Bearer {}", api_key))
            .map_err(|e| format!("Invalid API key: {}", e))?,
    );
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

    let response = client
        .post(&endpoint)
        .headers(headers)
        .json(&request_body)
        .send()
        .await
        .map_err(|e| format!("Failed to reach Bedrock: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        return Err(format!("Bedrock request failed ({}): {}", status, text));
    }

    let json: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("Failed to parse response: {}", e))?;

    json["output"]["message"]["content"]
        .as_array()
        .and_then(|c| c.iter().find_map(|b| b["text"].as_str()))
        .map(str::to_owned)
        .ok_or_else(|| "Bedrock returned a response without text content".to_string())
}

// ─── Note Metadata ────────────────────────────────────────────────────────────

#[tauri::command]
async fn upsert_note_metadata(meta: NoteMetadata) -> Result<(), String> {
    sqlite::migrate()?;
    sqlite::upsert_note_metadata(&meta)
}

#[tauri::command]
async fn get_sentiment_trend(note_ids: Vec<String>) -> Result<Vec<NoteMetadata>, String> {
    sqlite::migrate()?;
    sqlite::get_sentiment_trend(&note_ids)
}

// ─── CRM Push ─────────────────────────────────────────────────────────────────

#[tauri::command]
async fn push_to_hubspot(
    api_key: String,
    note_title: String,
    note_body: String,
) -> Result<(), String> {
    use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE};

    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();

    let body = serde_json::json!({
        "properties": {
            "hs_note_body": format!("{}\n\n{}", note_title, note_body),
            "hs_timestamp": timestamp.to_string(),
        }
    });

    let client = reqwest::Client::new();
    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&format!("Bearer {}", api_key))
            .map_err(|e| format!("Invalid HubSpot API key: {}", e))?,
    );
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

    let response = client
        .post("https://api.hubapi.com/crm/v3/objects/notes")
        .headers(headers)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Failed to reach HubSpot: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        return Err(format!("HubSpot request failed ({}): {}", status, text));
    }

    Ok(())
}

#[tauri::command]
async fn push_to_salesforce(
    instance_url: String,
    access_token: String,
    note_title: String,
    note_body: String,
) -> Result<(), String> {
    use chrono::Utc;
    use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE};

    let today = Utc::now().format("%Y-%m-%d").to_string();

    let body = serde_json::json!({
        "Subject": note_title,
        "Description": note_body,
        "Status": "Completed",
        "ActivityDate": today,
    });

    let endpoint = format!("{}/services/data/v59.0/sobjects/Task/", instance_url.trim_end_matches('/'));

    let client = reqwest::Client::new();
    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&format!("Bearer {}", access_token))
            .map_err(|e| format!("Invalid Salesforce access token: {}", e))?,
    );
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

    let response = client
        .post(&endpoint)
        .headers(headers)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Failed to reach Salesforce: {}", e))?;

    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        return Err(format!("Salesforce request failed ({}): {}", status, text));
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            load_notes,
            save_notes,
            search_notes,
            upsert_entities,
            delete_entities_for_note,
            query_entities,
            load_config,
            save_config,
            test_postgres_connection,
            invoke_bedrock_model,
            upsert_note_metadata,
            get_sentiment_trend,
            push_to_hubspot,
            push_to_salesforce,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
