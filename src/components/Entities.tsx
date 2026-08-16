import { useState } from "react";
import "./Entities.css";

export interface ExtractedEntities {
  people: EntityItem[];
  topics: EntityItem[];
  projects: EntityItem[];
  concerns: EntityItem[];
  teams: EntityItem[];
}

export interface EntityItem {
  id: string;
  name: string;
  context: string;
  noteId: string;
  noteTitle: string;
}

interface EntitiesProps {
  entities: ExtractedEntities;
  onClose: () => void;
}

type EntityTab = keyof ExtractedEntities;

const TAB_CONFIG: { key: EntityTab; label: string; icon: string }[] = [
  { key: "people", label: "People", icon: "👤" },
  { key: "topics", label: "Topics", icon: "💬" },
  { key: "projects", label: "Projects", icon: "📁" },
  { key: "concerns", label: "Concerns", icon: "⚠️" },
  { key: "teams", label: "Teams", icon: "👥" },
];

function Entities({ entities, onClose }: EntitiesProps) {
  const [activeTab, setActiveTab] = useState<EntityTab>("people");

  const currentItems = entities[activeTab];

  return (
    <div className="entities-overlay" onClick={onClose}>
      <div className="entities-modal" onClick={(e) => e.stopPropagation()}>
        <div className="entities-header">
          <h2>🔍 Extracted Entities</h2>
          <button className="entities-close-btn" onClick={onClose} aria-label="Close entities">
            ×
          </button>
        </div>

        <p className="entities-description">
          AI-extracted entities from your notes. These are automatically identified and categorized.
        </p>

        <div className="entities-tabs">
          {TAB_CONFIG.map((tab) => (
            <button
              key={tab.key}
              className={`entity-tab ${activeTab === tab.key ? "active" : ""}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <span className="tab-icon">{tab.icon}</span>
              <span className="tab-label">{tab.label}</span>
              <span className="tab-count">{entities[tab.key].length}</span>
            </button>
          ))}
        </div>

        <div className="entities-content">
          {currentItems.length === 0 ? (
            <div className="entities-empty">
              <span className="empty-icon">
                {TAB_CONFIG.find((t) => t.key === activeTab)?.icon}
              </span>
              <p>No {activeTab} extracted yet.</p>
              <p className="empty-hint">
                Start writing notes and the AI will automatically identify {activeTab} mentioned in your conversations.
              </p>
            </div>
          ) : (
            <div className="entities-list">
              {currentItems.map((item) => (
                <div key={item.id} className="entity-card">
                  <div className="entity-card-header">
                    <span className="entity-name">{item.name}</span>
                    <span className="entity-source">from: {item.noteTitle}</span>
                  </div>
                  <p className="entity-context">{item.context}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Entities;
