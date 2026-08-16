use std::fs;
use std::path::PathBuf;

use super::models::AppConfig;

fn get_data_dir() -> PathBuf {
    let dir = dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("smart-notepad");
    fs::create_dir_all(&dir).ok();
    dir
}

fn config_path() -> PathBuf {
    get_data_dir().join("config.json")
}

pub fn load_config() -> Result<AppConfig, String> {
    let path = config_path();
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    let data = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read config file: {}", e))?;
    let config: AppConfig = serde_json::from_str(&data)
        .map_err(|e| format!("Failed to parse config file: {}", e))?;
    Ok(config)
}

pub fn save_config(config: &AppConfig) -> Result<(), String> {
    let path = config_path();
    let data = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {}", e))?;
    fs::write(&path, data)
        .map_err(|e| format!("Failed to write config file: {}", e))?;
    Ok(())
}
