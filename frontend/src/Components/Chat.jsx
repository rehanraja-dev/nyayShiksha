import React, { useState, useLayoutEffect, useRef, useEffect } from "react";
// import "./Chat.css";
const BOT_DEFAULT = {
  id: "bot-0",
  from: "bot",
  text: "Hi — ask me about your legal rights. Try: \"What should I do if police detain me?\"",
  ts: Date.now()
};

function formatTime(ts){
  const d = new Date(ts);
  return d.toLocaleTimeString([], {hour: "2-digit", minute:"2-digit"});
}
    
export default function Chat(){
  const [messages, setMessages] = useState(() => {
    try {
      const raw = localStorage.getItem("legal_chat_msgs");
      return raw ? JSON.parse(raw) : [BOT_DEFAULT];
    } catch {
      return [BOT_DEFAULT];
    }
  });
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [rawModal, setRawModal] = useState(null);
  const listRef = useRef(null);
  const recognitionRef = useRef(null);
  const [recognizing, setRecognizing] = useState(false);
  const baseInputRef = useRef("");
  const [continuous, setContinuous] = useState(false);
  const [modeReplace, setModeReplace] = useState(false);
  const [interimPreview, setInterimPreview] = useState('');
  const streamRef = useRef(null);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('nyay_theme') || 'dark'; } catch { return 'dark'; }
  });

  function streamBotText(fullText, raw) {
    if (streamRef.current) {
      try { clearTimeout(streamRef.current.timer); } catch(e){}
      streamRef.current = null;
    }

    const id = "bot-" + Date.now();
    setMessages(prev => [...prev, { id, from: 'bot', text: '', ts: Date.now(), raw }]);

    const chars = Array.from(fullText);
    let idx = 0;
    let cancelled = false;

    function step() {
      if (cancelled) return;
      idx += 1;
      setMessages(prev => prev.map(m => m.id === id ? { ...m, text: chars.slice(0, idx).join('') } : m));
      if (idx >= chars.length) {
        streamRef.current = null;
        return;
      }

      const last = chars[idx-1] || '';
      let delay = 18;
      if (/[,;:\-]/.test(last)) delay = 120;
      if (/[.!?]/.test(last)) delay = 220;
      if (last === '\n') delay = 260;
      if (last === ' ') delay = 10;

      const timer = setTimeout(step, delay);
      streamRef.current = { timer, cancel: () => { cancelled = true; try { clearTimeout(timer); } catch(e){} } };
    }

    const initial = setTimeout(step, 120);
    streamRef.current = { timer: initial, cancel: () => { cancelled = true; try { clearTimeout(initial); } catch(e){} } };
    return id;
  }

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recog = new SpeechRecognition();
    recog.lang = 'en-US';
    recog.interimResults = true;
    recog.continuous = continuous;

    recog.onstart = () => {
      baseInputRef.current = (typeof input === 'string') ? input : '';
      setRecognizing(true);
    };

    recog.onend = () => {
      setRecognizing(false);
      if (recognitionRef.current && continuous) {
        try { recognitionRef.current.start(); } catch(e){}
      } else {
        baseInputRef.current = '';
      }
    };

    recog.onresult = (ev) => {
      try {
        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = 0; i < ev.results.length; i++) {
          const r = ev.results[i];
          if (r.isFinal) finalTranscript += r[0].transcript;
          else interimTranscript += r[0].transcript;
        }

        const base = baseInputRef.current || '';
        const baseSep = base.trim() ? base.trim() + ' ' : '';

        if (finalTranscript) {
          const newVal = modeReplace ? finalTranscript.trim() : (baseSep + finalTranscript).trim();
          setInput(newVal);
          baseInputRef.current = newVal;
          setInterimPreview('');
        } else {
          setInterimPreview(interimTranscript.trim());
          if (!modeReplace) {
            setInput((baseSep + interimTranscript).trim());
          }
        }
      } catch (e) {
        // ignore
      }
    };

    recognitionRef.current = recog;

    return () => {
      try { recog.onresult = null; recog.onend = null; recog.onstart = null; } catch(e){}
      recognitionRef.current = null;
    };
  }, []);

  useEffect(() => {
    try {
      if (theme === 'light') document.body.classList.add('light-theme');
      else document.body.classList.remove('light-theme');
      localStorage.setItem('nyay_theme', theme);
    } catch (e) {}
  }, [theme]);

  useLayoutEffect(() => {
    localStorage.setItem("legal_chat_msgs", JSON.stringify(messages));
    if (listRef.current) {
      listRef.current.scrollTo({
        top: listRef.current.scrollHeight,
        behavior: "smooth"
      });
    }
  }, [messages]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
      if (streamRef.current && typeof streamRef.current.cancel === 'function') {
        try { streamRef.current.cancel(); } catch (e) {}
      } else if (streamRef.current && streamRef.current.timer) {
        try { clearTimeout(streamRef.current.timer); } catch (e) {}
      }
      streamRef.current = null;
    };
  }, []);
  
  async function sendMessage(e){
    e && e.preventDefault();
    const text = input.trim();
    if (!text) return;
    const userMsg = { id: Date.now().toString(), from: "user", text, ts: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/query/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: text })
      });
      if (!res.ok) {
        const t = await res.text();
        throw new Error(`Server ${res.status}: ${t}`);
      }
      const data = await res.json();
      const answer = data.answer || extractFallback(data.raw || data);
      streamBotText(answer, data.raw || data);
    } catch (err) {
      setMessages(prev => [...prev, { id: "bot-err-" + Date.now(), from: "bot", text: "Error: " + err.message, ts: Date.now() }]);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function extractFallback(raw){
    try {
      if (!raw) return "No answer returned.";
      if (typeof raw === "string") {
        if (raw === "[object Object]") return "Sorry, there was a technical issue. Please try again.";
        return raw;
      }
      if (raw.answer) return raw.answer;
      if (raw.text) return raw.text;
      if (raw.choices && Array.isArray(raw.choices) && raw.choices[0]) {
        const c = raw.choices[0];
        if (c.message && c.message.content) return c.message.content;
        if (c.text) return c.text;
      }
      if (typeof raw === "object") {
        return "Sorry, there was a technical issue and the response could not be understood. Please try again.";
      }
      return String(raw);
    } catch {
      return "Could not parse response.";
    }
  }

  function clearChat(){
    setMessages([BOT_DEFAULT]);
    localStorage.removeItem("legal_chat_msgs");
  }

  return (
    <div className="chat-shell">
      <header className="chat-header">
        <div className="brand">
          <div className="logo">⚖️</div>
          <div>
            <div className="title">NyayShiksha</div>
            <div className="subtitle">Quick rights guidance (Informational only)</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="btn ghost" onClick={clearChat} title="Clear chat">Clear</button>
          <button
            className="btn ghost"
            onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}
            title="Toggle light/dark theme"
          >
            {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
          </button>
        </div>
      </header>

      <main className="chat-main">
        <div className="messages" ref={listRef}>
          {messages.map(m => (
            <div key={m.id} className={`msg-row ${m.from === "user" ? "user" : "bot"}`}>
              <div className="msg">
                <div className="msg-text">{m.text}</div>
                <div className="msg-meta">
                  <span className="time">{formatTime(m.ts)}</span>
                </div>
              </div>
            </div>
          ))}
          {loading && (
            <div className="msg-row bot">
              <div className="msg typing">
                <div className="dot" /><div className="dot" /><div className="dot" />
              </div>
            </div>
          )}
        </div>

        <form className="composer" onSubmit={sendMessage}>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Ask about rights, procedures or next steps..."
            aria-label="Type your question"
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) sendMessage(e); }}
          />
          
          <button
            type="button"
            className={`btn mic-btn ${recognizing ? 'active' : ''}`}
            onClick={() => {
              const r = recognitionRef.current;
              if (!r) {
                alert('Speech recognition not supported in this browser. Use Chrome/Edge.');
                return;
              }
              if (recognizing) {
                try { r.stop(); } catch(e){}
              } else {
                baseInputRef.current = input || '';
                try { r.start(); } catch(e){}
              }
            }}
            aria-pressed={recognizing}
            aria-label={recognizing ? 'Stop recording' : 'Start voice input'}
          >
            {recognizing ? '🎤…' : '🎙️'}
          </button>
          <button className="btn primary" type="submit" disabled={loading || !input.trim()}>
            {loading ? "Sending…" : "Send"}
          </button>
        </form>

        {error && <div className="error">Error: {error}</div>}
      </main>

      <footer className="chat-footer">
        <small>Not legal advice — for informational use. For emergencies call local authorities.</small>
      </footer>
    </div>
  );
}
