import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { addNetworkStateListener } from 'expo-network';
import { DEFAULT_SERVER, NOTIFICATION_POLL_MS } from '../config';
import S from '../strings';
import {
  api, clearPersonalData, flushOutbox, outbox, setConnectionHandler, setOwner, setServer, setToken, setUnauthorizedHandler,
} from '../lib/api';
import { termsFor } from '../lib/format';
import { readJson, readToken, saveJson, saveToken } from '../lib/storage';

const SERVER = 'campusly-server';
const ME = 'campusly-me';
const APP_ROLES = ['student', 'faculty', 'staff'];

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

export function AppProvider({ children }) {
  const [booting, setBooting] = useState(true);
  const [server, setServerState] = useState('');
  const [user, setUserState] = useState(null);
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState([]); // reports and messages of this account that wait for a connection
  const [notifs, setNotifs] = useState({ unread: 0, notifications: [] });
  const [chat, setChat] = useState({ on: true, unread: 0 });
  // Goes up when something new arrived, so open pages load again.
  const [liveTick, setLiveTick] = useState(0);
  const [toastText, setToastText] = useState('');
  const toastTimer = useRef();
  const lastUnread = useRef(0);

  const toast = useCallback((text) => {
    setToastText(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(''), 4000);
  }, []);
  const refreshQueued = useCallback(() => setQueued(outbox.mine()), []);

  const setUser = useCallback((u) => { setUserState(u); saveJson(ME, u); }, []);

  // keep: true leaves saved pages and waiting items on the phone, for when the same person signs in again.
  const logout = useCallback(async ({ keep = false } = {}) => {
    // A person who chose to sign out also ends the session on the server (best effort). keep: true means it already ended.
    if (!keep) api('/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setOwner(null);
    setUserState(null);
    setQueued([]);
    setNotifs({ unread: 0, notifications: [] });
    setChat({ on: true, unread: 0 });
    lastUnread.current = 0;
    await saveToken(null);
    if (!keep) await clearPersonalData();
  }, []);

  const login = useCallback(async (token, u) => {
    const last = await readJson(ME);
    if (!last || last.id !== u.id) await clearPersonalData(); // someone else used this phone before
    setToken(token);
    setOwner(u.id);
    await saveToken(token);
    setUser(u);
    refreshQueued();
  }, [setUser, refreshQueued]);

  // A new address always needs a new sign-in, so a token is never sent to a different server.
  const changeServer = useCallback(async (address) => {
    await logout({ keep: true });
    setServer(address);
    setServerState(address);
    await saveJson(SERVER, address);
  }, [logout]);

  const refreshMe = useCallback(() => api('/auth/me').then((d) => setUser(d.user)).catch(() => {}), [setUser]);

  // Start: open with the saved profile at once, also without a connection.
  useEffect(() => {
    setConnectionHandler(setOnline);
    setUnauthorizedHandler(() => { logout({ keep: true }); toast(S.signIn.ended); });
    (async () => {
      const [address, token, me] = await Promise.all([readJson(SERVER), readToken(), readJson(ME), outbox.load()]);
      const use = address || DEFAULT_SERVER;
      setServer(use);
      setServerState(use);
      if (token && me && use) {
        setToken(token);
        setOwner(me.id);
        setUserState(me);
        refreshQueued();
      } else if (token) await saveToken(null); // left over from an older install
      setBooting(false);
    })();
  }, [logout, toast, refreshQueued]);

  const userId = user && APP_ROLES.includes(user.role) && !user.mustChangePassword ? user.id : null;
  const instId = user && user.institution ? user.institution.id : null;

  const sendWaiting = useCallback(async () => {
    if (!outbox.mine().length) return;
    const { sent, refused } = await flushOutbox();
    refreshQueued();
    if (sent) { toast(S.offline.sent(sent)); setLiveTick((t) => t + 1); }
    if (refused) toast(S.offline.refused(refused));
  }, [refreshQueued, toast]);

  const refreshChat = useCallback(() => api('/messages')
    .then((d) => setChat({ on: true, unread: d.unread }))
    // An older server has no messages: hide the tab.
    .catch((e) => { if (e.status === 404) setChat({ on: false, unread: 0 }); }), []);

  // Asks for news. When the server answers, waiting items are sent too.
  const refreshNews = useCallback(async () => {
    try {
      const d = await api('/notifications');
      setNotifs(d);
      if (d.unread > lastUnread.current) setLiveTick((t) => t + 1);
      lastUnread.current = d.unread;
    } catch { return; }
    await refreshChat();
    await sendWaiting();
  }, [refreshChat, sendWaiting]);

  useEffect(() => {
    if (!userId) return undefined;
    const check = () => { refreshNews(); refreshMe(); };
    check();
    api(`/meta?institution=${instId}`).catch(() => {}); // saved now, so a report can be written offline later
    let n = 0;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      n += 1;
      if (n % 4) refreshNews(); else check();
    }, NOTIFICATION_POLL_MS);
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    // The phone only tells us that a network exists. Whether the server can be reached is decided by the requests.
    const net = addNetworkStateListener((s) => { if (s.isConnected === false) setOnline(false); else refreshNews(); });
    return () => { clearInterval(timer); app.remove(); net.remove(); };
  }, [userId, instId, refreshNews, refreshMe]);

  const markAllRead = useCallback(async () => {
    setNotifs((n) => ({ ...n, unread: 0 }));
    lastUnread.current = 0;
    await api('/notifications/read-all', { method: 'POST' }).catch(() => {});
  }, []);

  // Keeps a report or message for later. Returns false when the phone could not save it.
  const queue = useCallback(async (path, body) => {
    const ok = await outbox.add(path, body);
    refreshQueued();
    if (!ok) toast(S.offline.storageFull);
    return ok;
  }, [refreshQueued, toast]);

  let phase = 'app';
  if (!server) phase = 'connect';
  else if (!user) phase = 'signin';
  else if (!APP_ROLES.includes(user.role)) phase = 'admin';
  else if (user.mustChangePassword) phase = 'password';

  const value = useMemo(() => ({
    booting, phase, server, changeServer, user, setUser, login, logout, online, queued, queue, notifs, markAllRead,
    chat, refreshChat, liveTick, toast, toastText, terms: termsFor(user && user.institution && user.institution.type),
  }), [booting, phase, server, changeServer, user, setUser, login, logout, online, queued, queue, notifs, markAllRead,
    chat, refreshChat, liveTick, toast, toastText]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
