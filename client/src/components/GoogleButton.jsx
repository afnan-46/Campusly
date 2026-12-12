import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

// "Sign in with Google", shown only when the server has a Google client ID.
// Google checks the person's Gmail; the server then finds the account with that email.
let scriptPromise = null;
function loadGoogle() {
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve(window.google);
      s.onerror = () => { scriptPromise = null; reject(new Error('Could not load Google sign-in.')); };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

let clientIdPromise = null;
const googleClientId = () => {
  if (!clientIdPromise) clientIdPromise = api('/meta').then((m) => m.googleClientId || null).catch(() => null);
  return clientIdPromise;
};

export default function GoogleButton({ onCredential, text = 'signin_with' }) {
  const box = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    googleClientId().then((id) => {
      if (!id || !live) return null;
      return loadGoogle().then((g) => {
        if (!live || !box.current) return;
        g.accounts.id.initialize({ client_id: id, callback: (r) => onCredential(r.credential), ux_mode: 'popup' });
        g.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', text, shape: 'pill', width: Math.min(360, box.current.offsetWidth || 320) });
        setReady(true);
      });
    }).catch(() => {});
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="google-wrap" hidden={!ready}>
      <div className="or-line"><span>or</span></div>
      <div ref={box} className="google-btn" />
    </div>
  );
}
