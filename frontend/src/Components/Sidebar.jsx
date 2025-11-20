import React from "react";

export default function Sidebar({ onNewChat, onOpenProfile }) {
  return (
    <aside className="sidebar" aria-label="Sidebar">
      <div className="sidebar-brand">
        <div className="sidebar-logo">⚖️</div>
           <div className="sidebar-title">NyayShiksha</div>
      </div>

      <div className="sidebar-actions">
        <button
          className="btn sidebar-btn"
          onClick={() => onNewChat && onNewChat()}
          aria-label="Start new chat"
        >
          ➕ New Chat
        </button>

        <button
          className="btn sidebar-btn ghost"
          onClick={() => onOpenProfile && onOpenProfile()}
          aria-label="Open profile"
        >
          👤 Profile
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Main menu">
        <ul>
          <li tabIndex="0" className="sidebar-menu-item">Chat History</li>
          <li tabIndex="0" className="sidebar-menu-item">Settings</li>
          <li tabIndex="0" className="sidebar-menu-item">Integrations</li>
        </ul>
      </nav>
    </aside>
  );
}
