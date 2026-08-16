use rusqlite::{params, Connection};
use std::path::PathBuf;

use super::models::{EntityDocument, NoteDocument, NoteMetadata, NotesStore, TreeNodeDocument};

fn get_db_path() -> PathBuf {
    let dir = dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("smart-notepad");
    std::fs::create_dir_all(&dir).ok();
    dir.join("notes.db")
}

fn open() -> Result<Connection, String> {
    let conn = Connection::open(get_db_path())
        .map_err(|e| format!("Failed to open SQLite DB: {}", e))?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
        .map_err(|e| format!("Failed to set pragmas: {}", e))?;
    Ok(conn)
}

pub fn migrate() -> Result<(), String> {
    let conn = open()?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS notes (
            id          TEXT PRIMARY KEY,
            title       TEXT NOT NULL,
            content     TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL,
            updated_at  TEXT NOT NULL,
            tags        TEXT NOT NULL DEFAULT '[]'
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
            id UNINDEXED,
            title,
            content,
            content=notes,
            content_rowid=rowid
        );

        CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
            INSERT INTO notes_fts(rowid, id, title, content)
            VALUES (new.rowid, new.id, new.title, new.content);
        END;
        CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
            INSERT INTO notes_fts(notes_fts, rowid, id, title, content)
            VALUES ('delete', old.rowid, old.id, old.title, old.content);
            INSERT INTO notes_fts(rowid, id, title, content)
            VALUES (new.rowid, new.id, new.title, new.content);
        END;
        CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
            INSERT INTO notes_fts(notes_fts, rowid, id, title, content)
            VALUES ('delete', old.rowid, old.id, old.title, old.content);
        END;

        CREATE TABLE IF NOT EXISTS tree (
            json TEXT NOT NULL DEFAULT '[]'
        );
        INSERT OR IGNORE INTO tree(rowid, json) VALUES (1, '[]');

        CREATE TABLE IF NOT EXISTS entities (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            context     TEXT NOT NULL DEFAULT '',
            note_id     TEXT NOT NULL,
            note_title  TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS entities_type ON entities(entity_type);
        CREATE INDEX IF NOT EXISTS entities_name ON entities(entity_type, name COLLATE NOCASE);

        CREATE TABLE IF NOT EXISTS note_metadata (
            note_id     TEXT PRIMARY KEY,
            sentiment   TEXT NOT NULL DEFAULT 'neutral',
            note_label  TEXT NOT NULL DEFAULT '',
            updated_at  TEXT NOT NULL
        );
        ",
    )
    .map_err(|e| format!("Migration failed: {}", e))?;
    Ok(())
}

// ─── Notes ────────────────────────────────────────────────────────────────────

pub fn load_notes() -> Result<NotesStore, String> {
    let conn = open()?;

    let mut stmt = conn
        .prepare("SELECT id, title, content, created_at, updated_at, tags FROM notes")
        .map_err(|e| e.to_string())?;

    let notes: Vec<NoteDocument> = stmt
        .query_map([], |row| {
            Ok(NoteDocument {
                id: row.get(0)?,
                title: row.get(1)?,
                content: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                tags: serde_json::from_str(&row.get::<_, String>(5)?)
                    .unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let tree_json: String = conn
        .query_row("SELECT json FROM tree WHERE rowid=1", [], |r| r.get(0))
        .unwrap_or_else(|_| "[]".to_string());

    let tree: Vec<TreeNodeDocument> =
        serde_json::from_str(&tree_json).unwrap_or_default();

    Ok(NotesStore { notes, tree })
}

pub fn save_notes(store: &NotesStore) -> Result<(), String> {
    let mut conn = open()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    // Upsert each note
    for note in &store.notes {
        let tags = serde_json::to_string(&note.tags).unwrap_or_else(|_| "[]".to_string());
        tx.execute(
            "INSERT INTO notes(id,title,content,created_at,updated_at,tags)
             VALUES(?1,?2,?3,?4,?5,?6)
             ON CONFLICT(id) DO UPDATE SET
               title=excluded.title,
               content=excluded.content,
               created_at=excluded.created_at,
               updated_at=excluded.updated_at,
               tags=excluded.tags",
            params![note.id, note.title, note.content, note.created_at, note.updated_at, tags],
        )
        .map_err(|e| e.to_string())?;
    }

    // Remove deleted notes
    let ids_json = serde_json::to_string(
        &store.notes.iter().map(|n| &n.id).collect::<Vec<_>>(),
    )
    .unwrap_or_else(|_| "[]".to_string());
    tx.execute(
        "DELETE FROM notes WHERE id NOT IN (SELECT value FROM json_each(?))",
        params![ids_json],
    )
    .map_err(|e| e.to_string())?;

    // Persist tree
    let tree_json = serde_json::to_string(&store.tree).unwrap_or_else(|_| "[]".to_string());
    tx.execute("UPDATE tree SET json=?1 WHERE rowid=1", params![tree_json])
        .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

// ─── Search ───────────────────────────────────────────────────────────────────

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub id: String,
    pub title: String,
    pub snippet: String,
    pub updated_at: String,
}

pub fn search_notes(query: &str, notepad_id: Option<&str>, note_ids: Option<&[String]>) -> Result<Vec<SearchResult>, String> {
    let conn = open()?;

    // Build candidate id set from notepad filter
    let ids: Option<Vec<String>> = if let Some(ids) = note_ids {
        Some(ids.to_vec())
    } else {
        None
    };
    let _ = notepad_id; // used by caller to resolve ids

    let q = query.trim();
    if q.is_empty() {
        let mut results = Vec::new();
        let mut stmt = conn
            .prepare("SELECT id, title, content, updated_at FROM notes ORDER BY updated_at DESC LIMIT 50")
            .map_err(|e| e.to_string())?;
        stmt.query_map([], |row| {
            let content: String = row.get(2)?;
            Ok(SearchResult {
                id: row.get(0)?,
                title: row.get(1)?,
                snippet: content.chars().take(120).collect(),
                updated_at: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .for_each(|r| results.push(r));
        return Ok(results);
    }

    // FTS5 prefix search — append * for prefix matching
    let fts_query = format!("\"{}\"*", q.replace('"', ""));

    let mut results = Vec::new();
    let sql = if let Some(ref ids) = ids {
        let placeholders = ids.iter().enumerate().map(|(i, _)| format!("?{}", i + 2)).collect::<Vec<_>>().join(",");
        format!(
            "SELECT n.id, n.title, n.content, n.updated_at
             FROM notes_fts f JOIN notes n ON f.id = n.id
             WHERE notes_fts MATCH ?1 AND n.id IN ({})
             ORDER BY rank LIMIT 30",
            placeholders
        )
    } else {
        "SELECT n.id, n.title, n.content, n.updated_at
         FROM notes_fts f JOIN notes n ON f.id = n.id
         WHERE notes_fts MATCH ?1
         ORDER BY rank LIMIT 30".to_string()
    };

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;

    let map_row = |row: &rusqlite::Row| -> rusqlite::Result<SearchResult> {
        let content: String = row.get(2)?;
        Ok(SearchResult {
            id: row.get(0)?,
            title: row.get(1)?,
            snippet: content.chars().take(120).collect(),
            updated_at: row.get(3)?,
        })
    };

    if let Some(ref ids) = ids {
        let mut p: Vec<Box<dyn rusqlite::ToSql>> = vec![Box::new(fts_query)];
        for id in ids { p.push(Box::new(id.clone())); }
        stmt.query_map(rusqlite::params_from_iter(p.iter().map(|b| b.as_ref())), map_row)
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .for_each(|r| results.push(r));
    } else {
        stmt.query_map(params![fts_query], map_row)
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .for_each(|r| results.push(r));
    }

    Ok(results)
}

// ─── Entities ─────────────────────────────────────────────────────────────────

pub fn upsert_entities(entities: &[EntityDocument]) -> Result<(), String> {
    let mut conn = open()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for e in entities {
        tx.execute(
            "INSERT INTO entities(id,name,entity_type,context,note_id,note_title,created_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7)
             ON CONFLICT(id) DO UPDATE SET
               name=excluded.name,
               context=excluded.context,
               note_title=excluded.note_title",
            params![e.id, e.name, e.entity_type, e.context, e.note_id, e.note_title, e.created_at],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_entities_for_note(note_id: &str) -> Result<(), String> {
    let conn = open()?;
    conn.execute("DELETE FROM entities WHERE note_id=?1", params![note_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn query_entities(entity_type: Option<&str>, prefix: Option<&str>) -> Result<Vec<EntityDocument>, String> {
    let conn = open()?;

    let (sql, p1, p2): (&str, String, String) = match (entity_type, prefix) {
        (Some(t), Some(p)) => (
            "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities WHERE entity_type=?1 AND name LIKE ?2 COLLATE NOCASE ORDER BY name LIMIT 20",
            t.to_string(), format!("{}%", p)
        ),
        (Some(t), None) => (
            "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities WHERE entity_type=?1 ORDER BY name LIMIT 100",
            t.to_string(), String::new()
        ),
        (None, Some(p)) => (
            "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities WHERE name LIKE ?1 COLLATE NOCASE ORDER BY entity_type,name LIMIT 50",
            format!("{}%", p), String::new()
        ),
        (None, None) => (
            "SELECT id,name,entity_type,context,note_id,note_title,created_at FROM entities ORDER BY entity_type,name LIMIT 200",
            String::new(), String::new()
        ),
    };

    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;

    let rows = match (entity_type, prefix) {
        (Some(_), Some(_)) => stmt.query_map(params![p1, p2], entity_from_row),
        (Some(_), None) => stmt.query_map(params![p1], entity_from_row),
        (None, Some(_)) => stmt.query_map(params![p1], entity_from_row),
        (None, None) => stmt.query_map([], entity_from_row),
    }
    .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(|r| r.ok()).collect())
}

fn entity_from_row(row: &rusqlite::Row) -> rusqlite::Result<EntityDocument> {
    Ok(EntityDocument {
        id: row.get(0)?,
        name: row.get(1)?,
        entity_type: row.get(2)?,
        context: row.get(3)?,
        note_id: row.get(4)?,
        note_title: row.get(5)?,
        created_at: row.get(6)?,
    })
}

// ─── Note Metadata ────────────────────────────────────────────────────────────

pub fn upsert_note_metadata(meta: &NoteMetadata) -> Result<(), String> {
    let conn = open()?;
    conn.execute(
        "INSERT OR REPLACE INTO note_metadata(note_id, sentiment, note_label, updated_at)
         VALUES(?1, ?2, ?3, ?4)",
        params![meta.note_id, meta.sentiment, meta.note_label, meta.updated_at],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn get_sentiment_trend(note_ids: &[String]) -> Result<Vec<NoteMetadata>, String> {
    if note_ids.is_empty() {
        return Ok(vec![]);
    }

    let conn = open()?;
    let ids_json = serde_json::to_string(note_ids).unwrap_or_else(|_| "[]".to_string());

    let mut stmt = conn
        .prepare(
            "SELECT note_id, sentiment, note_label, updated_at
             FROM note_metadata
             WHERE note_id IN (SELECT value FROM json_each(?1))
             ORDER BY updated_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![ids_json], |row| {
            Ok(NoteMetadata {
                note_id: row.get(0)?,
                sentiment: row.get(1)?,
                note_label: row.get(2)?,
                updated_at: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(rows)
}
