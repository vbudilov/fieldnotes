use mongodb::{bson::doc, options::ClientOptions, Client};

use super::models::{MongoConfig, NoteDocument, NotesStore, TreeNodeDocument};

/// Test MongoDB connection.
pub async fn test_connection(config: &MongoConfig) -> Result<(), String> {
    let client_options = ClientOptions::parse(&config.connection_string)
        .await
        .map_err(|e| format!("Invalid connection string: {}", e))?;

    let client = Client::with_options(client_options)
        .map_err(|e| format!("Failed to create client: {}", e))?;

    // Ping the database to verify connectivity
    client
        .database(&config.database)
        .run_command(doc! { "ping": 1 })
        .await
        .map_err(|e| format!("Connection failed: {}", e))?;

    Ok(())
}

/// Load notes from MongoDB.
pub async fn load_notes(config: &MongoConfig) -> Result<NotesStore, String> {
    let client_options = ClientOptions::parse(&config.connection_string)
        .await
        .map_err(|e| format!("Invalid connection string: {}", e))?;

    let client = Client::with_options(client_options)
        .map_err(|e| format!("Failed to create client: {}", e))?;

    let db = client.database(&config.database);

    // Load notes from the notes collection
    let notes_collection = db.collection::<NoteDocument>(&config.collection);
    let mut cursor = notes_collection
        .find(doc! {})
        .await
        .map_err(|e| format!("Failed to query notes: {}", e))?;

    let mut notes = Vec::new();
    use futures_util::StreamExt;
    while let Some(result) = cursor.next().await {
        match result {
            Ok(note) => notes.push(note),
            Err(e) => return Err(format!("Failed to read note: {}", e)),
        }
    }

    // Load tree structure from a separate collection
    let tree_collection_name = format!("{}_tree", &config.collection);
    let tree_collection = db.collection::<TreeNodeDocument>(&tree_collection_name);

    // We store the tree as a single document with id "root"
    let tree_doc = tree_collection
        .find_one(doc! { "id": "root" })
        .await
        .map_err(|e| format!("Failed to query tree: {}", e))?;

    let tree = match tree_doc {
        Some(root) => root.children.unwrap_or_default(),
        None => vec![],
    };

    Ok(NotesStore { notes, tree })
}

/// Save notes to MongoDB.
pub async fn save_notes(config: &MongoConfig, store: &NotesStore) -> Result<(), String> {
    let client_options = ClientOptions::parse(&config.connection_string)
        .await
        .map_err(|e| format!("Invalid connection string: {}", e))?;

    let client = Client::with_options(client_options)
        .map_err(|e| format!("Failed to create client: {}", e))?;

    let db = client.database(&config.database);

    // Replace all notes (simple approach for now — could be optimized with upserts)
    let notes_collection = db.collection::<NoteDocument>(&config.collection);
    notes_collection
        .drop()
        .await
        .map_err(|e| format!("Failed to clear notes: {}", e))?;

    if !store.notes.is_empty() {
        notes_collection
            .insert_many(&store.notes)
            .await
            .map_err(|e| format!("Failed to insert notes: {}", e))?;
    }

    // Save tree as a single root document
    let tree_collection_name = format!("{}_tree", &config.collection);
    let tree_collection = db.collection::<TreeNodeDocument>(&tree_collection_name);
    tree_collection
        .drop()
        .await
        .map_err(|e| format!("Failed to clear tree: {}", e))?;

    let root_doc = TreeNodeDocument {
        id: "root".to_string(),
        name: "root".to_string(),
        node_type: "root".to_string(),
        note_id: None,
        children: Some(store.tree.clone()),
    };
    tree_collection
        .insert_one(&root_doc)
        .await
        .map_err(|e| format!("Failed to save tree: {}", e))?;

    Ok(())
}
