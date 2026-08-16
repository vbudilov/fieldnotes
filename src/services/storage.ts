import { invoke } from "@tauri-apps/api/core";
import { Note } from "../App";
import { TreeNode } from "../components/TreeView";
import { PostgresConfig } from "../components/Settings";

interface NoteWire {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

interface TreeNodeWire {
  id: string;
  name: string;
  type: string;
  noteId?: string;
  children?: TreeNodeWire[];
}

interface NotesStoreWire {
  notes: NoteWire[];
  tree: TreeNodeWire[];
}

interface BedrockConfigWire {
  apiKey: string;
  region: string;
  modelId: string;
}

interface ModelConfigWire {
  accessMethod: string;
  directApiKey: string;
  bedrock: BedrockConfigWire;
}

interface AISettingsWire {
  selectedModel: string;
  chatgpt: ModelConfigWire;
  claude: ModelConfigWire;
  grok: ModelConfigWire;
}

interface AppConfigWire {
  storageBackend: string;
  postgres?: { connectionString: string };
  ai?: AISettingsWire;
  theme?: string;
  crm?: {
    provider: string;
    hubspot?: { apiKey: string };
    salesforce?: { instanceUrl: string; accessToken: string };
  };
}

// ─── Converters ───────────────────────────────────────────────────────────────

function noteToWire(note: Note): NoteWire {
  return {
    id: note.id,
    title: note.title,
    content: note.content,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    tags: note.tags,
  };
}

function wireToNote(wire: NoteWire): Note {
  return {
    id: wire.id,
    title: wire.title,
    content: wire.content,
    createdAt: new Date(wire.createdAt),
    updatedAt: new Date(wire.updatedAt),
    tags: wire.tags,
  };
}

function treeNodeToWire(node: TreeNode): TreeNodeWire {
  return {
    id: node.id,
    name: node.name,
    type: node.type,
    noteId: node.noteId,
    children: node.children?.map(treeNodeToWire),
  };
}

function wireToTreeNode(wire: TreeNodeWire): TreeNode {
  return {
    id: wire.id,
    name: wire.name,
    type: wire.type as TreeNode["type"],
    noteId: wire.noteId,
    children: wire.children?.map(wireToTreeNode),
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

export interface LoadedData {
  notes: Record<string, Note>;
  tree: TreeNode[];
}

export async function loadNotes(): Promise<LoadedData> {
  try {
    const store = await invoke<NotesStoreWire>("load_notes");
    const notes: Record<string, Note> = {};
    for (const wire of store.notes) {
      const note = wireToNote(wire);
      notes[note.id] = note;
    }
    const tree = store.tree.map(wireToTreeNode);
    return { notes, tree };
  } catch (error) {
    console.error("Failed to load notes:", error);
    return { notes: {}, tree: [] };
  }
}

export async function saveNotes(notes: Record<string, Note>, tree: TreeNode[]): Promise<void> {
  const store: NotesStoreWire = {
    notes: Object.values(notes).map(noteToWire),
    tree: tree.map(treeNodeToWire),
  };
  try {
    await invoke("save_notes", { store });
  } catch (error) {
    console.error("Failed to save notes:", error);
    throw error;
  }
}

export interface SearchResult {
  id: string;
  title: string;
  snippet: string;
  updatedAt: string;
}

export async function searchNotes(query: string, noteIds?: string[]): Promise<SearchResult[]> {
  try {
    return await invoke<SearchResult[]>("search_notes", {
      query,
      noteIds: noteIds ?? null,
    });
  } catch (error) {
    console.error("Search failed:", error);
    return [];
  }
}

export interface EntityDoc {
  id: string;
  name: string;
  entityType: string;
  context: string;
  noteId: string;
  noteTitle: string;
  createdAt: string;
}

export async function upsertEntities(entities: EntityDoc[]): Promise<void> {
  try {
    await invoke("upsert_entities", { entities });
  } catch (error) {
    console.error("Failed to upsert entities:", error);
  }
}

export async function deleteEntitiesForNote(noteId: string): Promise<void> {
  try {
    await invoke("delete_entities_for_note", { noteId });
  } catch (error) {
    console.error("Failed to delete entities:", error);
  }
}

export async function queryEntities(entityType?: string, prefix?: string): Promise<EntityDoc[]> {
  try {
    return await invoke<EntityDoc[]>("query_entities", {
      entityType: entityType ?? null,
      prefix: prefix ?? null,
    });
  } catch (error) {
    console.error("Failed to query entities:", error);
    return [];
  }
}

export async function testPostgresConnection(config: PostgresConfig): Promise<void> {
  await invoke("test_postgres_connection", {
    config: { connectionString: config.connectionString },
  });
}

// ─── Note Metadata ────────────────────────────────────────────────────────────

export interface NoteMetadata {
  noteId: string;
  sentiment: string;
  noteLabel: string;
  updatedAt: string;
}

export async function upsertNoteMetadata(meta: NoteMetadata): Promise<void> {
  try {
    await invoke("upsert_note_metadata", { meta });
  } catch (error) {
    console.error("Failed to upsert note metadata:", error);
    throw error;
  }
}

export async function getSentimentTrend(noteIds: string[]): Promise<NoteMetadata[]> {
  try {
    return await invoke<NoteMetadata[]>("get_sentiment_trend", { noteIds });
  } catch (error) {
    console.error("Failed to get sentiment trend:", error);
    return [];
  }
}

// ─── CRM Push ─────────────────────────────────────────────────────────────────

export async function pushToHubSpot(
  apiKey: string,
  noteTitle: string,
  noteBody: string,
): Promise<void> {
  await invoke("push_to_hubspot", { apiKey, noteTitle, noteBody });
}

export async function pushToSalesforce(
  instanceUrl: string,
  accessToken: string,
  noteTitle: string,
  noteBody: string,
): Promise<void> {
  await invoke("push_to_salesforce", { instanceUrl, accessToken, noteTitle, noteBody });
}

// ─── Config ───────────────────────────────────────────────────────────────────

export interface AppConfig {
  storageBackend: "local" | "postgres";
  postgres?: PostgresConfig;
  ai?: AISettingsWire;
  theme?: "dark" | "light";
  crm?: {
    provider: "none" | "hubspot" | "salesforce";
    hubspot?: { apiKey: string };
    salesforce?: { instanceUrl: string; accessToken: string };
  };
}

export async function loadConfig(): Promise<AppConfig> {
  try {
    const config = await invoke<AppConfigWire>("load_config");
    return {
      storageBackend: config.storageBackend as "local" | "postgres",
      postgres: config.postgres
        ? { connectionString: config.postgres.connectionString }
        : undefined,
      ai: config.ai,
      theme: config.theme as "dark" | "light" | undefined,
      crm: config.crm
        ? {
            provider: config.crm.provider as "none" | "hubspot" | "salesforce",
            hubspot: config.crm.hubspot,
            salesforce: config.crm.salesforce,
          }
        : undefined,
    };
  } catch (error) {
    console.error("Failed to load config:", error);
    return { storageBackend: "local" };
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  const wire: AppConfigWire = {
    storageBackend: config.storageBackend,
    postgres: config.postgres
      ? { connectionString: config.postgres.connectionString }
      : undefined,
    ai: config.ai,
    theme: config.theme,
    crm: config.crm
      ? {
          provider: config.crm.provider,
          hubspot: config.crm.hubspot,
          salesforce: config.crm.salesforce,
        }
      : undefined,
  };
  try {
    await invoke("save_config", { config: wire });
  } catch (error) {
    console.error("Failed to save config:", error);
    throw error;
  }
}
