import { useState, useEffect, useCallback } from "react";
import { Note, SortField, SortDirection } from "../App";
import TreeView, { TreeNode } from "./TreeView";
import { searchNotes, SearchResult, EntityDoc } from "../services/storage";
import "./LeftPanel.css";

type EntityFilterType = "person" | "topic" | "project" | "concern" | null;

const ENTITY_FILTER_OPTIONS: Array<{ label: string; value: EntityFilterType }> = [
  { label: "All", value: null },
  { label: "People", value: "person" },
  { label: "Topics", value: "topic" },
  { label: "Projects", value: "project" },
  { label: "Concerns", value: "concern" },
];

interface LeftPanelProps {
  tree: TreeNode[];
  notes: Record<string, Note>;
  activeNoteId: string;
  onSelectNote: (id: string) => void;
  onAddNode: (parentId: string | null, type: "category" | "note") => void;
  onDeleteNode: (nodeId: string) => void;
  onRenameNode: (nodeId: string, newName: string) => void;
  viewMode: "tree" | "all";
  onViewModeChange: (mode: "tree" | "all") => void;
  sortField: SortField;
  sortDirection: SortDirection;
  onSortFieldChange: (field: SortField) => void;
  onSortDirectionChange: (dir: SortDirection) => void;
  allNotesSorted: Note[];
  findNotePath: (noteId: string) => string[] | null;
  entities?: EntityDoc[];
}

function LeftPanel({
  tree,
  notes,
  activeNoteId,
  onSelectNote,
  onAddNode,
  onDeleteNode,
  onRenameNode,
  viewMode,
  onViewModeChange,
  sortField,
  sortDirection,
  onSortFieldChange,
  onSortDirectionChange,
  allNotesSorted,
  findNotePath,
  entities,
}: LeftPanelProps) {
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [entityFilter, setEntityFilter] = useState<EntityFilterType>(null);

  const doSearch = useCallback(async (q: string) => {
    setIsSearching(true);
    const results = await searchNotes(q);
    setSearchResults(results);
    setIsSearching(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (searchQuery.trim()) {
        doSearch(searchQuery.trim());
      } else {
        setSearchResults([]);
        setEntityFilter(null);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [searchQuery, doSearch]);

  const toggleSortDirection = () => {
    onSortDirectionChange(sortDirection === "desc" ? "asc" : "desc");
  };

  // Keyboard shortcut: Ctrl/Cmd + N for new note
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "n") {
        e.preventDefault();
        setShowQuickAdd(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleQuickAddNote = (type: "notepad" | "note") => {
    if (type === "notepad") {
      onAddNode(null, "category");
    } else {
      // Add a note under the first available category, or create a notepad if none exists
      if (tree.length > 0) {
        onAddNode(tree[0].id, "note");
      } else {
        onAddNode(null, "category");
      }
    }
    setShowQuickAdd(false);
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Filtered entity results when a non-null entity filter is selected
  const filteredEntityResults: EntityDoc[] = (() => {
    if (!entityFilter || !entities || !searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    return entities.filter(
      (e) =>
        e.entityType === entityFilter &&
        e.name.toLowerCase().includes(q)
    );
  })();

  const handleEntityCardClick = (entity: EntityDoc) => {
    onSelectNote(entity.noteId);
    setSearchQuery("");
    setEntityFilter(null);
  };

  const isSearchActive = !!searchQuery.trim();

  return (
    <div className="left-panel-content">
      <div className="left-panel-header">
        <h2>📝 Notes</h2>
        <button
          className="quick-add-btn"
          onClick={() => setShowQuickAdd(!showQuickAdd)}
          title="Quick add (Ctrl/Cmd + N)"
        >
          + New
        </button>
      </div>

      {/* Quick Add Menu */}
      {showQuickAdd && (
        <div className="quick-add-menu">
          <button
            className="quick-add-option"
            onClick={() => handleQuickAddNote("notepad")}
          >
            <span className="option-icon">🏢</span>
            <div className="option-text">
              <div className="option-title">New Notepad</div>
              <div className="option-desc">Start a new top-level notepad</div>
            </div>
          </button>
          <button
            className="quick-add-option"
            onClick={() => handleQuickAddNote("note")}
          >
            <span className="option-icon">📝</span>
            <div className="option-text">
              <div className="option-title">Quick Note</div>
              <div className="option-desc">Add note to first notepad</div>
            </div>
          </button>
        </div>
      )}

      {/* View Mode Toggle */}
      <div className="view-mode-toggle">
        <button
          className={`view-mode-btn ${viewMode === "tree" ? "active" : ""}`}
          onClick={() => onViewModeChange("tree")}
          title="Tree view (by customer)"
        >
          🌲 Tree
        </button>
        <button
          className={`view-mode-btn ${viewMode === "all" ? "active" : ""}`}
          onClick={() => onViewModeChange("all")}
          title="All notes (chronological)"
        >
          📋 All Notes
        </button>
      </div>

      {/* Sort Controls */}
      <div className="sort-controls">
        <select
          className="sort-select"
          value={sortField}
          onChange={(e) => onSortFieldChange(e.target.value as SortField)}
          aria-label="Sort by"
        >
          <option value="updatedAt">Last Updated</option>
          <option value="createdAt">Date Created</option>
          <option value="title">Title</option>
        </select>
        <button
          className="sort-direction-btn"
          onClick={toggleSortDirection}
          title={sortDirection === "desc" ? "Newest first" : "Oldest first"}
          aria-label={`Sort ${sortDirection === "desc" ? "descending" : "ascending"}`}
        >
          {sortDirection === "desc" ? "↓" : "↑"}
        </button>
      </div>

      <div className="search-box">
        <input
          type="text"
          placeholder="Search notes…"
          aria-label="Search notes"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button className="search-clear-btn" onClick={() => { setSearchQuery(""); setEntityFilter(null); }} aria-label="Clear search">×</button>
        )}
      </div>

      {/* Content */}
      <div className="notes-list">
        {isSearchActive ? (
          <div className="search-results-list">
            {/* Entity filter chips */}
            <div className="entity-filter-chips">
              {ENTITY_FILTER_OPTIONS.map((opt) => (
                <button
                  key={String(opt.value)}
                  className={`entity-chip${entityFilter === opt.value ? " active" : ""}`}
                  onClick={() => setEntityFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {entityFilter !== null ? (
              // Entity-filtered results
              <>
                {filteredEntityResults.length === 0 ? (
                  <div className="search-status">No {entityFilter}s matching "{searchQuery}"</div>
                ) : (
                  filteredEntityResults.map((entity) => (
                    <div
                      key={entity.id}
                      className="entity-result-card"
                      onClick={() => handleEntityCardClick(entity)}
                    >
                      <div className="entity-result-name">{entity.name}</div>
                      {entity.context && (
                        <div className="entity-result-context">{entity.context}</div>
                      )}
                      <div className="entity-result-source">{entity.noteTitle}</div>
                    </div>
                  ))
                )}
              </>
            ) : (
              // Normal FTS search results
              <>
                {isSearching && <div className="search-status">Searching…</div>}
                {!isSearching && searchResults.length === 0 && (
                  <div className="search-status">No results for "{searchQuery}"</div>
                )}
                {searchResults.map((r) => (
                  <div
                    key={r.id}
                    className={`all-note-item ${r.id === activeNoteId ? "active" : ""}`}
                    onClick={() => onSelectNote(r.id)}
                  >
                    <div className="all-note-title">{r.title}</div>
                    <div className="all-note-preview">{r.snippet}</div>
                  </div>
                ))}
              </>
            )}
          </div>
        ) : viewMode === "tree" ? (
          <TreeView
            tree={tree}
            notes={notes}
            activeNoteId={activeNoteId}
            onSelectNote={onSelectNote}
            onAddNode={onAddNode}
            onDeleteNode={onDeleteNode}
            onRenameNode={onRenameNode}
            sortField={sortField}
            sortDirection={sortDirection}
          />
        ) : (
          <div className="all-notes-list">
            {allNotesSorted.map((note) => {
              const path = findNotePath(note.id);
              return (
                <div
                  key={note.id}
                  className={`all-note-item ${note.id === activeNoteId ? "active" : ""}`}
                  onClick={() => onSelectNote(note.id)}
                >
                  <div className="all-note-title">{note.title}</div>
                  {path && path.length > 0 && (
                    <div className="all-note-path">
                      {path.join(" › ")}
                    </div>
                  )}
                  <div className="all-note-meta">
                    <span className="all-note-date">
                      {sortField === "createdAt" ? "Created" : "Updated"}: {formatDate(sortField === "createdAt" ? note.createdAt : note.updatedAt)}
                    </span>
                    {note.tags.length > 0 && (
                      <div className="all-note-tags">
                        {note.tags.map((tag) => (
                          <span key={tag} className="tag">{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="all-note-preview">
                    {note.content.substring(0, 80)}
                    {note.content.length > 80 ? "..." : ""}
                  </div>
                </div>
              );
            })}
            {allNotesSorted.length === 0 && (
              <div className="all-notes-empty">
                <p>No notes yet. Create one from the tree view.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default LeftPanel;
