import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/literata/400.css';
import '@fontsource/literata/400-italic.css';
import '@fontsource/literata/500.css';
import '@fontsource/literata/600.css';
import '@fontsource/literata/700.css';
import '@fontsource/literata/700-italic.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/700.css';
import '@fontsource/lora/400.css';
import '@fontsource/lora/700.css';
import '@fontsource/crimson-pro/400.css';
import '@fontsource/crimson-pro/700.css';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/400-italic.css';
import '@fontsource/newsreader/600.css';
import '@fontsource/newsreader/700.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '@fontsource/roboto-mono/400.css';
import './styles/app.css';
import './styles/editor.css';
import App from './App.jsx';

import { roundTrip } from './lib/roundtrip.js';

window.__draftRoundTrip = roundTrip;

// A rendering bug should never leave a blank window: show a way back instead.
class Boundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error(error, info?.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="welcome"><div className="drag-strip" /><div className="welcome-inner">
        <h1 className="welcome-mark" style={{ fontSize: 28 }}>Something went wrong</h1>
        <p className="welcome-lede">Your notes are plain files on disk and are safe. Reloading usually fixes this.</p>
        <p className="mono" style={{ color: 'var(--text3)', userSelect: 'text' }}>{String(this.state.error?.message || this.state.error)}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>Reload</button>
      </div></div>
    );
  }
}

createRoot(document.getElementById('root')).render(<Boundary><App /></Boundary>);
