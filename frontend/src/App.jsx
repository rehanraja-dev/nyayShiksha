import React from "react";
import Chat from "./components/chat";
import Sidebar from "./components/sidebar";

function App() {
  const chatRef = React.useRef(null);

  function handleNewChat() {
    // If Chat had an exposed API via ref we could call it. For now, use localStorage clear and reload messages by forcing a reload.
    localStorage.removeItem("legal_chat_msgs");
    // reload page to reset chat state (simple approach)
    window.location.reload();
  }

  function handleOpenProfile() {
    alert("Profile panel not implemented yet. This is a placeholder.");
  }

  return (
    <div className="App app-shell">
      <Sidebar onNewChat={handleNewChat} onOpenProfile={handleOpenProfile} />
      <Chat ref={chatRef} />
    </div>
  );
}

export default App;



