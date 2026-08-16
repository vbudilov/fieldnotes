import { useState, useMemo, useRef, useEffect } from "react";
import { Note, SortField, SortDirection } from "../App";
import "./TreeView.css";

export type NodeType = "customer" | "project" | "meeting" | "category" | "subcategory" | "note";

export interface TreeNode {
  id: string;
  name: string;
  type: NodeType;
  children?: TreeNode[];
  /** Only present on "note" type nodes */
  noteId?: string;
}

// SVG icons per depth — rendered inline to avoid macOS emoji substitution
const DepthIcon = ({ depth }: { depth: number }) => {
  if (depth === 0) return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
    </svg>
  );
  if (depth === 2) return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
  );
  // depth 1, 3, 4 — folder
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
    </svg>
  );
};

// Maximum depth for category nodes (0-indexed). Notes can be added at any depth up to this.
const MAX_CATEGORY_DEPTH = 4;

interface TreeViewProps {
  tree: TreeNode[];
  notes: Record<string, Note>;
  activeNoteId: string;
  onSelectNote: (noteId: string) => void;
  onAddNode: (parentId: string | null, type: "category" | "note") => void;
  onDeleteNode: (nodeId: string) => void;
  onRenameNode: (nodeId: string, newName: string) => void;
  sortField: SortField;
  sortDirection: SortDirection;
}

function TreeView({ tree, notes, activeNoteId, onSelectNote, onAddNode, onDeleteNode, onRenameNode, sortField, sortDirection }: TreeViewProps) {
  const sortedTree = useMemo(() => {
    return sortNodes(tree, notes, sortField, sortDirection);
  }, [tree, notes, sortField, sortDirection]);

  return (
    <div className="tree-view">
      {sortedTree.map((node) => (
        <TreeNodeItem
          key={node.id}
          node={node}
          depth={0}
          notes={notes}
          activeNoteId={activeNoteId}
          onSelectNote={onSelectNote}
          onAddNode={onAddNode}
          onDeleteNode={onDeleteNode}
          onRenameNode={onRenameNode}
          sortField={sortField}
          sortDirection={sortDirection}
        />
      ))}
      <button
        className="tree-add-root"
        onClick={() => onAddNode(null, "category")}
        title="Add Notepad"
      >
        + Add Notepad
      </button>
    </div>
  );
}

function sortNodes(nodes: TreeNode[], notesMap: Record<string, Note>, sortField: SortField, sortDirection: SortDirection): TreeNode[] {
  const sorted = [...nodes].sort((a, b) => {
    let cmp: number;
    if (sortField === "title") {
      cmp = a.name.localeCompare(b.name);
    } else {
      const dateA = getNodeDate(a, notesMap, sortField);
      const dateB = getNodeDate(b, notesMap, sortField);
      cmp = dateA - dateB;
    }
    return sortDirection === "desc" ? -cmp : cmp;
  });

  return sorted.map((node) => {
    if (node.children && node.children.length > 0) {
      return { ...node, children: sortNodes(node.children, notesMap, sortField, sortDirection) };
    }
    return node;
  });
}

function getNodeDate(node: TreeNode, notesMap: Record<string, Note>, field: SortField): number {
  if (field === "title") return 0;

  if (node.noteId && notesMap[node.noteId]) {
    return notesMap[node.noteId][field].getTime();
  }

  if (node.children && node.children.length > 0) {
    const dates = node.children.map((child) => getNodeDate(child, notesMap, field));
    return Math.max(...dates, 0);
  }

  return 0;
}

interface AddPopoverProps {
  canAddCategory: boolean;
  onAdd: (type: "category" | "note") => void;
  onClose: () => void;
}

function AddPopover({ canAddCategory, onAdd, onClose }: AddPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  return (
    <div className="add-popover" ref={ref}>
      <button className="add-popover-option" onClick={() => { onAdd("note"); onClose(); }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/>
        </svg>
        Add Note
      </button>
      {canAddCategory && (
        <button className="add-popover-option" onClick={() => { onAdd("category"); onClose(); }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
          </svg>
          Add Category
        </button>
      )}
    </div>
  );
}

interface TreeNodeItemProps {
  node: TreeNode;
  depth: number;
  notes: Record<string, Note>;
  activeNoteId: string;
  onSelectNote: (noteId: string) => void;
  onAddNode: (parentId: string | null, type: "category" | "note") => void;
  onDeleteNode: (nodeId: string) => void;
  onRenameNode: (nodeId: string, newName: string) => void;
  sortField: SortField;
  sortDirection: SortDirection;
}

function TreeNodeItem({ node, depth, notes, activeNoteId, onSelectNote, onAddNode, onDeleteNode, onRenameNode, sortField, sortDirection }: TreeNodeItemProps) {
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(node.name);
  const [showPopover, setShowPopover] = useState(false);

  const isNote = node.type === "note";
  const hasChildren = node.children && node.children.length > 0;
  const canAddCategory = depth < MAX_CATEGORY_DEPTH - 1;
  const isActive = isNote && node.noteId === activeNoteId;

  const sortedChildren = useMemo(() => {
    if (!node.children || node.children.length === 0) return [];
    return sortNodes(node.children, notes, sortField, sortDirection);
  }, [node.children, notes, sortField, sortDirection]);

  const handleClick = () => {
    if (isNote && node.noteId) {
      onSelectNote(node.noteId);
    } else {
      setExpanded(!expanded);
    }
  };

  const handleRename = () => {
    if (editName.trim() && editName !== node.name) {
      onRenameNode(node.id, editName.trim());
    }
    setEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleRename();
    if (e.key === "Escape") {
      setEditName(node.name);
      setEditing(false);
    }
  };

  const noteDate = isNote && node.noteId && notes[node.noteId]
    ? notes[node.noteId][sortField === "title" ? "updatedAt" : sortField]
    : null;

  return (
    <div className="tree-node">
      <div
        className={`tree-node-row ${isActive ? "active" : ""} ${isNote ? "is-note" : ""}`}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={handleClick}
      >
        {!isNote && (
          <span className={`tree-arrow ${expanded ? "expanded" : ""}`}>
            {hasChildren ? "▸" : " "}
          </span>
        )}

        <span className="tree-icon">
          {isNote ? (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
            </svg>
          ) : (
            <DepthIcon depth={Math.min(depth, 4)} />
          )}
        </span>

        {editing ? (
          <input
            className="tree-rename-input"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            onBlur={handleRename}
            onKeyDown={handleKeyDown}
            onClick={(e) => e.stopPropagation()}
            autoFocus
            aria-label="Rename node"
          />
        ) : (
          <span className="tree-node-name">{node.name}</span>
        )}

        {noteDate && (
          <span className="tree-node-date">
            {noteDate.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </span>
        )}

        <div className="tree-node-actions">
          {!isNote && (
            <div className="add-btn-wrapper">
              <button
                className="tree-action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowPopover((v) => !v);
                }}
                title="Add…"
                aria-label={`Add item under ${node.name}`}
              >
                +
              </button>
              {showPopover && (
                <AddPopover
                  canAddCategory={canAddCategory}
                  onAdd={(type) => onAddNode(node.id, type)}
                  onClose={() => setShowPopover(false)}
                />
              )}
            </div>
          )}
          <button
            className="tree-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              setEditName(node.name);
              setEditing(true);
            }}
            title="Rename"
            aria-label={`Rename ${node.name}`}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button
            className="tree-action-btn delete"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteNode(node.id);
            }}
            title="Delete"
            aria-label={`Delete ${node.name}`}
          >
            ×
          </button>
        </div>
      </div>

      {!isNote && expanded && sortedChildren.length > 0 && (
        <div className="tree-children">
          {sortedChildren.map((child) => (
            <TreeNodeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              notes={notes}
              activeNoteId={activeNoteId}
              onSelectNote={onSelectNote}
              onAddNode={onAddNode}
              onDeleteNode={onDeleteNode}
              onRenameNode={onRenameNode}
              sortField={sortField}
              sortDirection={sortDirection}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default TreeView;
