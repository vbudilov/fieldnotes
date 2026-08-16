import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import LeftPanel from "./components/LeftPanel";
import NoteEditor from "./components/NoteEditor";
import RightPanel from "./components/RightPanel";
import Settings, { AppSettings, PostgresConfig } from "./components/Settings";
import Entities from "./components/Entities";
import { TreeNode } from "./components/TreeView";
import * as storage from "./services/storage";
import "./App.css";

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  tags: string[];
}

export type SortField = "createdAt" | "updatedAt" | "title";
export type SortDirection = "asc" | "desc";


function normalizeBedrockModelId(provider: "chatgpt" | "claude", modelId: string): string {
  if (
    provider === "chatgpt" &&
    (!modelId ||
      modelId === "gpt-4o" ||
      modelId.startsWith("openai.gpt-5") ||
      modelId === "openai.codex")
  ) {
    return "openai.gpt-oss-120b-1:0";
  }

  return modelId;
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Default sample data for first-time use
const DEFAULT_NOTES: Record<string, Note> = {
  "note-1": {
    id: "note-1",
    title: "Welcome to Sales Notepad",
    content: "Sales Notepad is built around the way sales engineers actually work — structured around notepads, categories, and notes, with AI analysis running in the background as you type.\n\nThe tree on the left is freely hierarchical:\n  Notepad → Category → Subcategory (up to 5 levels deep) → Note\n\nNotes can be added at any level. Categories can be nested up to 5 levels deep.\n\nStart by clicking \"+ Add Notepad\" at the bottom of the left panel, then build out categories for each account or workstream. Every note you write is automatically analyzed for action items, pain points, stakeholders, and deal signals.\n\nOpen the right panel (arrow on the right edge) to see live AI analysis for the note you are currently editing.",
    createdAt: new Date("2026-08-13T08:00:00"),
    updatedAt: new Date("2026-08-13T08:00:00"),
    tags: ["welcome"],
  },
  "note-2": {
    id: "note-2",
    title: "How the Tree Works",
    content: "The hierarchy is flexible — up to 5 levels of categories, with notes attachable at any level.\n\nNotepad (level 1)\nTop-level container. Typically one per account or major workstream. Use the company name or project name.\n\nCategories (levels 2–5)\nOrganize however makes sense for your work. Common patterns:\n  Account → Deal → Meeting (3 levels)\n  Account → Quarter → Deal → Meeting (4 levels)\n  Team → Account → Deal → Meeting → Prep (5 levels)\n\nHover over any category in the tree and click + to add either a Note or a nested Category inside it. Clicking + at the deepest allowed level (5) only offers Add Note.\n\nNote\nNotes can live at any level in the tree — you don't have to go all the way to the bottom. A quick note can sit directly under a Notepad if that's all you need.\n\nTip: use the Tree / All Notes toggle at the top of the left panel. \"All Notes\" gives you a flat chronological list sorted by last updated — useful for quickly finding something you wrote recently.",
    createdAt: new Date("2026-08-13T08:01:00"),
    updatedAt: new Date("2026-08-13T08:01:00"),
    tags: ["tips", "navigation"],
  },
  "note-3": {
    id: "note-3",
    title: "Live AI Analysis",
    content: "As you type, the AI panel on the right analyzes your note in real time. It surfaces:\n\nAction Items — tasks and follow-ups mentioned in the note (\"send the security questionnaire\", \"schedule technical deep dive\")\n\nPain Points — problems the customer expressed (\"current tool is too slow\", \"team can't collaborate across regions\")\n\nStakeholders — people mentioned and their roles\n\nPricing Signals — any budget or pricing discussion\n\nTechnical Requirements — integration needs, compliance requirements, infrastructure constraints\n\nDeal Health Score — a 0-100 score based on overall sentiment and deal signals in the note\n\nTo use AI analysis you need to configure an AI provider. Open Settings (gear icon, top right) and choose Claude via AWS Bedrock, Claude via Anthropic API, or OpenAI. The app uses the Bedrock Converse API when Bedrock is selected.",
    createdAt: new Date("2026-08-13T08:02:00"),
    updatedAt: new Date("2026-08-13T08:02:00"),
    tags: ["tips", "ai"],
  },
  "note-4": {
    id: "note-4",
    title: "Writing Better Notes",
    content: "The AI analysis gets significantly more useful when your notes are specific. A few habits that help:\n\nName everyone — write \"Sarah (VP Eng) said...\" not just \"they said\". The AI picks up stakeholders by name and role.\n\nCapture objections verbatim — exact quotes give the AI better signal for pain points and deal health.\n\nWrite next steps explicitly — phrases like \"Action: send proposal by Friday\" or \"Follow up: schedule security review\" are reliably extracted as action items.\n\nNote who owns each action — \"Action (us): ...\" vs \"Action (them): ...\" helps you track what you are waiting on.\n\nDate your meetings in the tree node name — \"Demo 08/20\" instead of just \"Demo\" keeps the history readable as the deal progresses.\n\nDeal health score responds to language — a note full of blockers and objections will score low; a note with clear next steps and positive signals will score high. Use it as a gut-check after each meeting.",
    createdAt: new Date("2026-08-13T08:03:00"),
    updatedAt: new Date("2026-08-13T08:03:00"),
    tags: ["tips", "best-practices"],
  },
};

const DEFAULT_TREE: TreeNode[] = [
  {
    id: "cust-1",
    name: "Sales Notepad",
    type: "customer",
    children: [
      {
        id: "proj-1",
        name: "Getting Started",
        type: "project",
        children: [
          {
            id: "meet-1",
            name: "Overview",
            type: "meeting",
            children: [
              { id: "tn-1", name: "Welcome to Sales Notepad", type: "note", noteId: "note-1" },
              { id: "tn-2", name: "How the Tree Works", type: "note", noteId: "note-2" },
            ],
          },
          {
            id: "meet-2",
            name: "Tips & Best Practices",
            type: "meeting",
            children: [
              { id: "tn-3", name: "Live AI Analysis", type: "note", noteId: "note-3" },
              { id: "tn-4", name: "Writing Better Notes", type: "note", noteId: "note-4" },
            ],
          },
        ],
      },
    ],
  },
];

function App() {
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showEntities, setShowEntities] = useState(false);
  const [loading, setLoading] = useState(true);

  // View mode and sorting
  const [viewMode, setViewMode] = useState<"tree" | "all">("tree");
  const [sortField, setSortField] = useState<SortField>("updatedAt");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

  // PostgreSQL connection status
  const [connectionStatus, setConnectionStatus] = useState<"disconnected" | "connecting" | "connected" | "error">("disconnected");

  // App settings
  const [appSettings, setAppSettings] = useState<AppSettings>({
    ai: {
      selectedModel: "claude",
      chatgpt: {
        accessMethod: "direct",
        directApiKey: "",
        bedrock: { apiKey: "", region: "us-east-1", modelId: "openai.gpt-oss-120b-1:0" },
      },
      claude: {
        accessMethod: "direct",
        directApiKey: "",
        bedrock: { apiKey: "", region: "us-east-1", modelId: "global.anthropic.claude-sonnet-4-6" },
      },
      grok: {
        accessMethod: "direct",
        directApiKey: "",
        bedrock: { apiKey: "", region: "us-east-1", modelId: "" },
      },
    },
    storage: "local",
    postgres: { connectionString: "" },
    theme: "dark",
    crm: { provider: "none", hubspot: { apiKey: "" }, salesforce: { instanceUrl: "", accessToken: "" } },
  });

  // Notes and tree state
  const [notes, setNotes] = useState<Record<string, Note>>(DEFAULT_NOTES);
  const [tree, setTree] = useState<TreeNode[]>(DEFAULT_TREE);
  const [activeNoteId, setActiveNoteId] = useState<string>("note-1"); // note-1 is the welcome note

  // Debounce save ref
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesRef = useRef(notes);
  const treeRef = useRef(tree);

  // Keep refs in sync
  useEffect(() => { notesRef.current = notes; }, [notes]);
  useEffect(() => { treeRef.current = tree; }, [tree]);

  // Load data on startup
  useEffect(() => {
    async function loadData() {
      try {
        // Load config first
        const config = await storage.loadConfig();
        setAppSettings((prev) => ({
          ...prev,
          storage: (config.storageBackend === "postgres" && config.postgres?.connectionString) ? "postgres" : "local",
          postgres: config.postgres || prev.postgres,
          theme: config.theme || prev.theme,
          crm: config.crm ? {
            provider: config.crm.provider,
            hubspot: config.crm.hubspot || prev.crm.hubspot,
            salesforce: config.crm.salesforce || prev.crm.salesforce,
          } : prev.crm,
          ai: config.ai
            ? {
                selectedModel: (config.ai.selectedModel as AppSettings["ai"]["selectedModel"]) || prev.ai.selectedModel,
                chatgpt: {
                  ...prev.ai.chatgpt,
                  ...config.ai.chatgpt,
                  accessMethod: ((config.ai.chatgpt?.accessMethod) as AppSettings["ai"]["chatgpt"]["accessMethod"]) || "direct",
                  bedrock: { ...prev.ai.chatgpt.bedrock, ...config.ai.chatgpt?.bedrock, modelId: normalizeBedrockModelId("chatgpt", config.ai.chatgpt?.bedrock?.modelId || "") },
                },
                claude: {
                  ...prev.ai.claude,
                  ...config.ai.claude,
                  accessMethod: ((config.ai.claude?.accessMethod) as AppSettings["ai"]["claude"]["accessMethod"]) || "direct",
                  bedrock: { ...prev.ai.claude.bedrock, ...config.ai.claude?.bedrock, modelId: normalizeBedrockModelId("claude", config.ai.claude?.bedrock?.modelId || "") },
                },
                grok: {
                  ...prev.ai.grok,
                  ...config.ai.grok,
                  accessMethod: "direct" as const,
                  bedrock: { ...prev.ai.grok.bedrock, ...config.ai.grok?.bedrock, modelId: "" },
                },
              }
            : prev.ai,
        }));

        // Load notes
        const data = await storage.loadNotes();
        if (Object.keys(data.notes).length > 0 || data.tree.length > 0) {
          setNotes(data.notes);
          setTree(data.tree);
          const firstNoteId = Object.keys(data.notes)[0];
          if (firstNoteId) setActiveNoteId(firstNoteId);
        }
        // else: keep default sample data
      } catch (error) {
        console.error("Failed to load data:", error);
        // Keep defaults on error
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Debounced save
  const scheduleSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      storage.saveNotes(notesRef.current, treeRef.current).catch((e) => {
        console.error("Auto-save failed:", e);
      });
    }, 1000); // Save 1 second after last change
  }, []);

  // Apply theme to document root
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", appSettings.theme);
  }, [appSettings.theme]);

  // Test PostgreSQL connection
  const handleTestConnection = async (config: PostgresConfig) => {
    setConnectionStatus("connecting");
    try {
      await storage.testPostgresConnection(config);
      setConnectionStatus("connected");
    } catch {
      setConnectionStatus("error");
    }
  };

  // Save settings
  const handleSaveSettings = async (newSettings: AppSettings) => {
    setAppSettings(newSettings);
    try {
      await storage.saveConfig({
        storageBackend: newSettings.storage,
        postgres: newSettings.storage === "postgres" ? newSettings.postgres : undefined,
        ai: newSettings.ai,
        theme: newSettings.theme,
        crm: newSettings.crm.provider !== "none" ? newSettings.crm : undefined,
      });
    } catch (error) {
      console.error("Failed to save config:", error);
    }
  };

  const activeNote = notes[activeNoteId] || Object.values(notes)[0];

  // Sibling notes for meeting prep (other notes under the same parent tree node)
  const siblingNotes = useMemo(() => {
    if (!activeNoteId) return [];
    const findSiblings = (nodes: TreeNode[], targetNoteId: string): Note[] => {
      for (const node of nodes) {
        if (node.children) {
          const sibling = node.children.find(c => c.noteId === targetNoteId);
          if (sibling) {
            return node.children
              .filter(c => c.noteId && c.noteId !== targetNoteId && notes[c.noteId])
              .map(c => notes[c.noteId!]);
          }
          const deeper = findSiblings(node.children, targetNoteId);
          if (deeper.length > 0) return deeper;
        }
      }
      return [];
    };
    return findSiblings(tree, activeNoteId);
  }, [tree, activeNoteId, notes]);

  // Sentiment history for the sparkline (siblings + active note, ordered by updatedAt)
  const sentimentHistory = useMemo(() => {
    // We store sentiment per note in metadata — for now derive from entities as proxy
    // This gets populated properly once upsertNoteMetadata is called from RightPanel
    return [] as Array<{ label: string; sentiment: string }>;
  }, []);

  // Tag handlers
  const handleTagAdd = useCallback((tag: string) => {
    if (!tag.trim() || !activeNoteId) return;
    setNotes(prev => {
      const note = prev[activeNoteId];
      if (!note || note.tags.includes(tag.trim())) return prev;
      return { ...prev, [activeNoteId]: { ...note, tags: [...note.tags, tag.trim()] } };
    });
    scheduleSave();
  }, [activeNoteId, scheduleSave]);

  const handleTagRemove = useCallback((tag: string) => {
    if (!activeNoteId) return;
    setNotes(prev => {
      const note = prev[activeNoteId];
      if (!note) return prev;
      return { ...prev, [activeNoteId]: { ...note, tags: note.tags.filter(t => t !== tag) } };
    });
    scheduleSave();
  }, [activeNoteId, scheduleSave]);

  // All notes sorted
  const allNotesSorted = useMemo(() => {
    const notesList = Object.values(notes);
    return notesList.sort((a, b) => {
      let cmp: number;
      if (sortField === "title") {
        cmp = a.title.localeCompare(b.title);
      } else {
        cmp = a[sortField].getTime() - b[sortField].getTime();
      }
      return sortDirection === "desc" ? -cmp : cmp;
    });
  }, [notes, sortField, sortDirection]);

  const findNotePath = (nodes: TreeNode[], noteId: string, path: string[] = []): string[] | null => {
    for (const node of nodes) {
      if (node.noteId === noteId) return path;
      if (node.children) {
        const found = findNotePath(node.children, noteId, [...path, node.name]);
        if (found) return found;
      }
    }
    return null;
  };

  // Tree manipulation helpers
  const addNodeToTree = (nodes: TreeNode[], parentId: string | null, newNode: TreeNode): TreeNode[] => {
    if (parentId === null) return [...nodes, newNode];
    return nodes.map((node) => {
      if (node.id === parentId) return { ...node, children: [...(node.children || []), newNode] };
      if (node.children) return { ...node, children: addNodeToTree(node.children, parentId, newNode) };
      return node;
    });
  };

  const deleteNodeFromTree = (nodes: TreeNode[], nodeId: string): TreeNode[] => {
    return nodes.filter((node) => node.id !== nodeId).map((node) => {
      if (node.children) return { ...node, children: deleteNodeFromTree(node.children, nodeId) };
      return node;
    });
  };

  const renameNodeInTree = (nodes: TreeNode[], nodeId: string, newName: string): TreeNode[] => {
    return nodes.map((node) => {
      if (node.id === nodeId) return { ...node, name: newName };
      if (node.children) return { ...node, children: renameNodeInTree(node.children, nodeId, newName) };
      return node;
    });
  };

  const collectNoteIds = (node: TreeNode): string[] => {
    const ids: string[] = [];
    if (node.noteId) ids.push(node.noteId);
    if (node.children) node.children.forEach((child) => ids.push(...collectNoteIds(child)));
    return ids;
  };

  const findNode = (nodes: TreeNode[], nodeId: string): TreeNode | undefined => {
    for (const node of nodes) {
      if (node.id === nodeId) return node;
      if (node.children) {
        const found = findNode(node.children, nodeId);
        if (found) return found;
      }
    }
    return undefined;
  };

  // Handlers (all trigger auto-save)
  const handleAddNode = (parentId: string | null, type: "category" | "note") => {
    const id = generateId();

    if (type === "note") {
      const noteId = `note-${id}`;
      const now = new Date();
      const newNote: Note = { id: noteId, title: "New Note", content: "", createdAt: now, updatedAt: now, tags: [] };
      setNotes((prev) => ({ ...prev, [noteId]: newNote }));
      const newNode: TreeNode = { id, name: "New Note", type: "note", noteId };
      setTree((prev) => addNodeToTree(prev, parentId, newNode));
      setActiveNoteId(noteId);
    } else {
      // parentId === null means a root-level notepad
      const name = parentId === null ? "New Notepad" : "New Category";
      const nodeType = parentId === null ? "customer" : "project";
      const newNode: TreeNode = { id, name, type: nodeType, children: [] };
      setTree((prev) => addNodeToTree(prev, parentId, newNode));
    }
    scheduleSave();
  };

  const handleDeleteNode = (nodeId: string) => {
    const node = findNode(tree, nodeId);
    if (node) {
      const noteIdsToDelete = collectNoteIds(node);
      if (noteIdsToDelete.length > 0) {
        setNotes((prev) => {
          const updated = { ...prev };
          noteIdsToDelete.forEach((nid) => delete updated[nid]);
          return updated;
        });
        if (noteIdsToDelete.includes(activeNoteId)) {
          const remaining = Object.keys(notes).filter((nid) => !noteIdsToDelete.includes(nid));
          setActiveNoteId(remaining[0] || "");
        }
      }
    }
    setTree((prev) => deleteNodeFromTree(prev, nodeId));
    scheduleSave();
  };

  const handleRenameNode = (nodeId: string, newName: string) => {
    setTree((prev) => renameNodeInTree(prev, nodeId, newName));
    const node = findNode(tree, nodeId);
    if (node?.noteId) {
      setNotes((prev) => ({ ...prev, [node.noteId!]: { ...prev[node.noteId!], title: newName } }));
    }
    scheduleSave();
  };

  const handleNoteChange = (content: string) => {
    setNotes((prev) => ({ ...prev, [activeNoteId]: { ...prev[activeNoteId], content, updatedAt: new Date() } }));
    scheduleSave();
  };

  const handleTitleChange = (title: string) => {
    setNotes((prev) => ({ ...prev, [activeNoteId]: { ...prev[activeNoteId], title, updatedAt: new Date() } }));
    const updateTreeNodeName = (nodes: TreeNode[]): TreeNode[] => {
      return nodes.map((node) => {
        if (node.noteId === activeNoteId) return { ...node, name: title };
        if (node.children) return { ...node, children: updateTreeNodeName(node.children) };
        return node;
      });
    };
    setTree(updateTreeNodeName);
    scheduleSave();
  };

  // Entities loaded from DB
  const [entities, setEntities] = useState<storage.EntityDoc[]>([]);

  const loadEntities = useCallback(async () => {
    const docs = await storage.queryEntities();
    setEntities(docs);
  }, []);

  useEffect(() => { loadEntities(); }, [loadEntities]);

  // Persist AI-extracted entities to DB after analysis completes
  const handleEntitiesExtracted = useCallback(async (extracted: storage.EntityDoc[]) => {
    if (extracted.length === 0) return;
    await storage.upsertEntities(extracted);
    await loadEntities();
  }, [loadEntities]);

  const entitiesByType = useMemo(() => ({
    people: entities.filter((e) => e.entityType === "person").map((e) => ({ id: e.id, name: e.name, context: e.context, noteId: e.noteId, noteTitle: e.noteTitle })),
    topics: entities.filter((e) => e.entityType === "topic").map((e) => ({ id: e.id, name: e.name, context: e.context, noteId: e.noteId, noteTitle: e.noteTitle })),
    projects: entities.filter((e) => e.entityType === "project").map((e) => ({ id: e.id, name: e.name, context: e.context, noteId: e.noteId, noteTitle: e.noteTitle })),
    concerns: entities.filter((e) => e.entityType === "concern").map((e) => ({ id: e.id, name: e.name, context: e.context, noteId: e.noteId, noteTitle: e.noteTitle })),
    teams: entities.filter((e) => e.entityType === "team").map((e) => ({ id: e.id, name: e.name, context: e.context, noteId: e.noteId, noteTitle: e.noteTitle })),
  }), [entities]);

  if (loading) {
    return (
      <div className="app-container">
        <div className="loading-screen">
          <p>Loading notes...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container" data-theme={appSettings.theme}>
      {/* Top Bar */}
      <div className="top-bar">
        <div className="top-bar-left">
          <span className="app-title">Smart Notepad</span>
        </div>
        <div className="top-bar-right">
          <button className="top-bar-btn" onClick={() => setShowEntities(true)} title="View extracted entities">
            🔍 Entities
          </button>
          <button className="top-bar-btn" onClick={() => setShowSettings(true)} title="Settings">
            ⚙️ Settings
          </button>
        </div>
      </div>

      <div className="app-body">
        <button className="panel-toggle left-toggle" onClick={() => setLeftPanelOpen(!leftPanelOpen)} title={leftPanelOpen ? "Collapse notes list" : "Expand notes list"}>
          {leftPanelOpen ? "◀" : "▶"}
        </button>

        <div className={`panel left-panel ${leftPanelOpen ? "open" : "closed"}`}>
          <LeftPanel
            tree={tree}
            notes={notes}
            activeNoteId={activeNoteId}
            onSelectNote={setActiveNoteId}
            onAddNode={handleAddNode}
            onDeleteNode={handleDeleteNode}
            onRenameNode={handleRenameNode}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            sortField={sortField}
            sortDirection={sortDirection}
            onSortFieldChange={setSortField}
            onSortDirectionChange={setSortDirection}
            allNotesSorted={allNotesSorted}
            findNotePath={(noteId) => findNotePath(tree, noteId)}
            entities={entities}
          />
        </div>

        <div className="panel middle-panel">
          {activeNote ? (
            <NoteEditor
              note={activeNote}
              onContentChange={handleNoteChange}
              onTitleChange={handleTitleChange}
              siblingNotes={siblingNotes}
              onSelectNote={setActiveNoteId}
              onTagAdd={handleTagAdd}
              onTagRemove={handleTagRemove}
            />
          ) : (
            <div className="no-note-selected">
              <p>Select a note or create one from the tree.</p>
            </div>
          )}
        </div>

        <div className={`panel right-panel ${rightPanelOpen ? "open" : "closed"}`}>
          {activeNote && (
            <RightPanel
              note={activeNote}
              settings={appSettings}
              onHighlightText={(startIndex, endIndex) => {
                console.log("Highlight text:", startIndex, endIndex);
              }}
              onEntitiesExtracted={handleEntitiesExtracted}
              sentimentHistory={sentimentHistory}
            />
          )}
        </div>

        <button className="panel-toggle right-toggle" onClick={() => setRightPanelOpen(!rightPanelOpen)} title={rightPanelOpen ? "Collapse AI panel" : "Expand AI panel"}>
          {rightPanelOpen ? "▶" : "◀"}
        </button>
      </div>

      {showSettings && (
        <Settings
          settings={appSettings}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
          connectionStatus={connectionStatus}
          onTestConnection={handleTestConnection}
        />
      )}

      {showEntities && (
        <Entities entities={entitiesByType} onClose={() => setShowEntities(false)} />
      )}
    </div>
  );
}

export default App;
