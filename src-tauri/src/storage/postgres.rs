use tokio_postgres::NoTls;

use super::models::{EntityDocument, NoteDocument, NotesStore, PostgresConfig, TreeNodeDocument};

async fn connect(config: &PostgresConfig) -> Result<tokio_postgres::Client, String> {
    let (client, connection) = tokio_postgres::connect(&config.connection_string, NoTls)
        .await
        .map_err(|e| format!("PostgreSQL connection failed: {}", e))?;

    tokio::spawn(async move {
        if let Err(e) = connection.await {
            eprintln!("PostgreSQL connection error: {}", e);
        }
    });

    Ok(client)
}

pub async fn migrate(config: &PostgresConfig) -> Result<(), String> {
    let client = connect(config).await?;

    client
        .batch_execute(
            "
            CREATE TABLE IF NOT EXISTS notes (
                id          TEXT PRIMARY KEY,
                title       TEXT NOT NULL,
                content     TEXT NOT NULL DEFAULT '',
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL,
                tags        JSONB NOT NULL DEFAULT '[]'
            );

            CREATE TABLE IF NOT EXISTS tree (
                id      INTEGER PRIMARY KEY DEFAULT 1,
                json    JSONB NOT NULL DEFAULT '[]'
            );
            INSERT INTO tree(id, json) VALUES(1, '[]') ON CONFLICT DO NOTHING;

            CREATE TABLE IF NOT EXISTS entities (
                id          TEXT PRIMARY KEY,
                name        TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                context     TEXT NOT NULL DEFAULT '',
                note_id     TEXT NOT NULL,
                note_title  TEXT NOT NULL DEFAULT '',
                created_at  TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS entities_type_name ON entities(entity_type, lower(name));
            ",
        )
        .await
        .map_err(|e| format!("PostgreSQL migration failed: {}", e))?;

    Ok(())
}

pub async fn test_connection(config: &PostgresConfig) -> Result<(), String> {
    let client = connect(config).await?;
    client
        .query_one("SELECT 1", &[])
        .await
        .map_err(|e| format!("PostgreSQL ping failed: {}", e))?;
    Ok(())
}

pub async fn load_notes(config: &PostgresConfig) -> Result<NotesStore, String> {
    let client = connect(config).await?;

    let rows = client
        .query(
            "SELECT id, title, content, created_at, updated_at, tags::text FROM notes",
            &[],
        )
        .await
        .map_err(|e| format!("Failed to load notes: {}", e))?;

    let notes = rows
        .iter()
        .map(|row| {
            let tags_str: String = row.get(5);
            NoteDocument {
                id: row.get(0),
                title: row.get(1),
                content: row.get(2),
                created_at: row.get(3),
                updated_at: row.get(4),
                tags: serde_json::from_str(&tags_str).unwrap_or_default(),
            }
        })
        .collect();

    let tree_row = client
        .query_opt("SELECT json::text FROM tree WHERE id=1", &[])
        .await
        .map_err(|e| format!("Failed to load tree: {}", e))?;

    let tree: Vec<TreeNodeDocument> = tree_row
        .and_then(|r| {
            let s: String = r.get(0);
            serde_json::from_str(&s).ok()
        })
        .unwrap_or_default();

    Ok(NotesStore { notes, tree })
}

pub async fn save_notes(config: &PostgresConfig, store: &NotesStore) -> Result<(), String> {
    let client = connect(config).await?;

    for note in &store.notes {
        let tags = serde_json::to_string(&note.tags).unwrap_or_else(|_| "[]".to_string());
        client
            .execute(
                "INSERT INTO notes(id,title,content,created_at,updated_at,tags)
                 VALUES($1,$2,$3,$4,$5,$6::jsonb)
                 ON CONFLICT(id) DO UPDATE SET
                   title=EXCLUDED.title,
                   content=EXCLUDED.content,
                   created_at=EXCLUDED.created_at,
                   updated_at=EXCLUDED.updated_at,
                   tags=EXCLUDED.tags",
                &[&note.id, &note.title, &note.content, &note.created_at, &note.updated_at, &tags],
            )
            .await
            .map_err(|e| format!("Failed to upsert note {}: {}", note.id, e))?;
    }

    // Delete notes not in this save
    if store.notes.is_empty() {
        client.execute("DELETE FROM notes", &[]).await.map_err(|e| e.to_string())?;
    } else {
        let ids: Vec<&str> = store.notes.iter().map(|n| n.id.as_str()).collect();
        client
            .execute(
                "DELETE FROM notes WHERE id != ALL($1::text[])",
                &[&ids],
            )
            .await
            .map_err(|e| format!("Failed to delete stale notes: {}", e))?;
    }

    let tree_json = serde_json::to_string(&store.tree).unwrap_or_else(|_| "[]".to_string());
    client
        .execute("UPDATE tree SET json=$1::jsonb WHERE id=1", &[&tree_json])
        .await
        .map_err(|e| format!("Failed to save tree: {}", e))?;

    Ok(())
}

pub async fn upsert_entities(config: &PostgresConfig, entities: &[EntityDocument]) -> Result<(), String> {
    let client = connect(config).await?;
    for e in entities {
        client.execute(
            "INSERT INTO entities(id,name,entity_type,context,note_id,note_title,created_at)
             VALUES($1,$2,$3,$4,$5,$6,$7)
             ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,context=EXCLUDED.context,note_title=EXCLUDED.note_title",
            &[&e.id, &e.name, &e.entity_type, &e.context, &e.note_id, &e.note_title, &e.created_at],
        ).await.map_err(|err| err.to_string())?;
    }
    Ok(())
}

pub async fn query_entities(
    config: &PostgresConfig,
    entity_type: Option<&str>,
    prefix: Option<&str>,
) -> Result<Vec<EntityDocument>, String> {
    let client = connect(config).await?;

    let rows = match (entity_type, prefix) {
        (Some(t), Some(p)) => {
            let pat = format!("{}%", p.to_lowercase());
            client.query(
                "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities WHERE entity_type=$1 AND lower(name) LIKE $2 ORDER BY name LIMIT 20",
                &[&t, &pat],
            ).await
        }
        (Some(t), None) => {
            client.query(
                "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities WHERE entity_type=$1 ORDER BY name LIMIT 100",
                &[&t],
            ).await
        }
        (None, Some(p)) => {
            let pat = format!("{}%", p.to_lowercase());
            client.query(
                "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities WHERE lower(name) LIKE $1 ORDER BY entity_type,name LIMIT 50",
                &[&pat],
            ).await
        }
        (None, None) => {
            client.query(
                "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities ORDER BY entity_type,name LIMIT 200",
                &[],
            ).await
        }
    }
    .map_err(|e| e.to_string())?;

    Ok(rows
        .iter()
        .map(|row| EntityDocument {
            id: row.get(0),
            name: row.get(1),
            entity_type: row.get(2),
            context: row.get(3),
            note_id: row.get(4),
            note_title: row.get(5),
            created_at: row.get(6),
        })
        .collect())
}
