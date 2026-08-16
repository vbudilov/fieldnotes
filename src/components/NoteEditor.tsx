import { useRef, useState } from "react";
import { Note } from "../App";
import "./NoteEditor.css";

interface NoteEditorProps {
  note: Note;
  onContentChange: (content: string) => void;
  onTitleChange: (title: string) => void;
  siblingNotes?: Note[];
  onSelectNote?: (noteId: string) => void;
  onTagAdd?: (tag: string) => void;
  onTagRemove?: (tag: string) => void;
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^[-*]\s+/gm, "")
    .replace(/\n+/g, " ")
    .trim();
}

function NoteEditor({
  note,
  onContentChange,
  onTitleChange,
  siblingNotes,
  onSelectNote,
  onTagAdd,
  onTagRemove,
}: NoteEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showTagInput, setShowTagInput] = useState(false);
  const [tagInputValue, setTagInputValue] = useState("");
  const [prepExpanded, setPrepExpanded] = useState(() => !note.content);

  const insertFormat = (before: string, after: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end);
    const replacement = before + (selected || "text") + after;
    const newValue = ta.value.slice(0, start) + replacement + ta.value.slice(end);
    onContentChange(newValue);
    requestAnimationFrame(() => {
      ta.focus();
      if (selected) ta.setSelectionRange(start + before.length, end + before.length);
      else ta.setSelectionRange(start + before.length, start + before.length + 4);
    });
  };

  const insertLinePrefix = (prefix: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const lineStart = ta.value.lastIndexOf("\n", pos - 1) + 1;
    // Toggle: if line already starts with prefix, remove it
    if (ta.value.slice(lineStart).startsWith(prefix)) {
      const newValue = ta.value.slice(0, lineStart) + ta.value.slice(lineStart + prefix.length);
      onContentChange(newValue);
      requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(pos - prefix.length, pos - prefix.length);
      });
    } else {
      const newValue = ta.value.slice(0, lineStart) + prefix + ta.value.slice(lineStart);
      onContentChange(newValue);
      requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(pos + prefix.length, pos + prefix.length);
      });
    }
  };

  const handleTagInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      commitTag();
    } else if (e.key === "Escape") {
      setShowTagInput(false);
      setTagInputValue("");
    }
  };

  const commitTag = () => {
    const trimmed = tagInputValue.trim();
    if (trimmed) {
      onTagAdd?.(trimmed);
    }
    setShowTagInput(false);
    setTagInputValue("");
  };

  // Only show meeting prep when this note is blank — it's context for starting a new note
  const isNoteEmpty = !note.content.trim();
  const hasSiblings = isNoteEmpty && siblingNotes && siblingNotes.length > 0;
  const recentSiblings = hasSiblings
    ? [...siblingNotes].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 3)
    : [];

  return (
    <div className="note-editor">
      <div className="editor-toolbar">
        <div className="toolbar-left">
          <button
            className="toolbar-btn"
            title="Bold"
            onClick={() => insertFormat("**", "**")}
          >
            <strong>B</strong>
          </button>
          <button
            className="toolbar-btn"
            title="Italic"
            onClick={() => insertFormat("*", "*")}
          >
            <em>I</em>
          </button>
          <button
            className="toolbar-btn"
            title="Bullet List"
            onClick={() => insertLinePrefix("- ")}
          >
            •
          </button>
          <button
            className="toolbar-btn"
            title="Heading"
            onClick={() => insertLinePrefix("## ")}
          >
            H
          </button>
          <span className="toolbar-divider" />
          <button
            className="toolbar-btn"
            title="Add Tag"
            onClick={() => setShowTagInput((v) => !v)}
          >
            🏷️
          </button>
        </div>
        <div className="toolbar-right">
          <span className="word-count">
            {note.content.split(/\s+/).filter(Boolean).length} words
          </span>
          <span className="last-edited" title={`Created: ${note.createdAt.toLocaleString()}`}>
            Updated:{" "}
            {note.updatedAt.toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </div>
      </div>

      {/* Tag chips row */}
      {((note.tags && note.tags.length > 0) || showTagInput) && (
        <div className="tag-chips">
          {(note.tags || []).map((tag) => (
            <span key={tag} className="tag-chip">
              {tag}
              {onTagRemove && (
                <button
                  className="tag-chip-remove"
                  onClick={() => onTagRemove(tag)}
                  aria-label={`Remove tag ${tag}`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
          {showTagInput && (
            <input
              className="tag-input"
              autoFocus
              value={tagInputValue}
              onChange={(e) => setTagInputValue(e.target.value)}
              onKeyDown={handleTagInputKeyDown}
              onBlur={commitTag}
              placeholder="tag name"
            />
          )}
        </div>
      )}

      <div className="editor-content">
        {/* Meeting Prep section */}
        {hasSiblings && (
          <div className="meeting-prep">
            <div
              className="meeting-prep-header"
              onClick={() => setPrepExpanded((v) => !v)}
              role="button"
              aria-expanded={prepExpanded}
            >
              <span className="prep-arrow">{prepExpanded ? "▾" : "▸"}</span>
              <span className="prep-label">Previous notes in this folder</span>
              <span className="prep-count">{siblingNotes!.length}</span>
            </div>
            {prepExpanded && (
              <div className="meeting-prep-cards">
                {recentSiblings.map((sibling) => (
                  <div
                    key={sibling.id}
                    className="meeting-prep-card"
                    onClick={() => onSelectNote?.(sibling.id)}
                    role="button"
                    tabIndex={0}
                    title="Click to open this note"
                    onKeyDown={(e) => { if (e.key === "Enter") onSelectNote?.(sibling.id); }}
                  >
                    <div className="prep-card-title">{sibling.title || "Untitled"}</div>
                    <div className="prep-card-preview">
                      {stripMarkdown(sibling.content).slice(0, 100) || "No content"}
                      {sibling.content.length > 100 ? "…" : ""}
                    </div>
                    <div className="prep-card-date">
                      {sibling.updatedAt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <input
          className="note-title-input"
          value={note.title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Note title..."
          aria-label="Note title"
        />
        <textarea
          ref={textareaRef}
          className="note-textarea"
          value={note.content}
          onChange={(e) => onContentChange(e.target.value)}
          placeholder={
            "Start writing your notes here...\n\nTips for sales engineers:\n• Document key pain points\n• Note decision makers and their roles\n• Track action items and next steps\n• Record technical requirements"
          }
          aria-label="Note content"
        />
      </div>
    </div>
  );
}

export default NoteEditor;
