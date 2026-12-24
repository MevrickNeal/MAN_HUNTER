import { useEffect, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Lock,
  LogOut,
  Map as MapIcon,
  Play,
  Plus,
  Radio,
  Search,
  Shield,
  Sliders,
  Smartphone,
  Terminal,
  Users,
  Wifi
} from 'lucide-react';
import { apiFetch, getToken, setToken } from './api';
import { MapConfigurator } from './components/MapConfigurator';
import { GameConfigPanel } from './components/GameConfigPanel';
import { LiveOperationsMap } from './components/LiveOperationsMap';
import { PlayersAndLeaderboard } from './components/PlayersAndLeaderboard';

interface MapItem {
  id: string;
  name: string;
  center_lat: number;
  center_lng: number;
  radius_m: number | null;
}

interface GameConfigItem {
  id: string;
  name: string;
  max_players: number;
  match_duration_sec: number;
}

interface MatchItem {
  id: string;
  code: string;
  title: string;
  status: string;
  map_name: string;
  center_lat?: number;
  center_lng?: number;
  radius_m?: number;
  player_count: number;
}

interface SessionUser {
  id: string;
  username: string;
  email: string;
  role: string;
}

type NavTab = 'live' | 'overview' | 'matches' | 'map' | 'rules' | 'players';

export function App() {
  const [token, setAuthToken] = useState<string | null>(getToken());
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [verifying, setVerifying] = useState<boolean>(!!getToken());
  const [bootStage, setBootStage] = useState<string[]>([]);
  const [booting, setBooting] = useState(false);

  const [tab, setTab] = useState<NavTab>('live');
  const [collapsed, setCollapsed] = useState(false);
  const [search, setSearch] = useState('');

  const [email, setEmail] = useState('admin@manhunter.local');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [apiStatus, setApiStatus] = useState<'online' | 'degraded'>('online');

  const [maps, setMaps] = useState<MapItem[]>([]);
  const [configs, setConfigs] = useState<GameConfigItem[]>([]);
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [serverPlayers, setServerPlayers] = useState<{ id: string; username: string }[]>([]);
  const [assignmentMode, setAssignmentMode] = useState<'computer_assigned' | 'user_assigned'>('computer_assigned');
  const [assignedHunterId, setAssignedHunterId] = useState<string>('');
  const [newTitle, setNewTitle] = useState('Sector Alpha Survival');
  const [selectedMapId, setSelectedMapId] = useState('');
  const [selectedConfigId, setSelectedConfigId] = useState('');
  const [clock, setClock] = useState(new Date().toLocaleTimeString('en-GB', { hour12: false }));

  const playerAppUrl =
    import.meta.env.VITE_PLAYER_APP_URL || 'https://man-hunter-player.vercel.app';

  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString('en-GB', { hour12: false })), 1000);
    return () => clearInterval(t);
  }, []);

  // Verify existing session token on app boot
  useEffect(() => {
    if (!token) {
      setVerifying(false);
      return;
    }
    setVerifying(true);
    apiFetch<{ user: SessionUser }>('/auth/me')
      .then((res) => {
        if (res.user.role !== 'admin') {
          setToken(null);
          setAuthToken(null);
          setError('ACCESS REVOKED: Admin clearance required.');
          return;
        }
        setSessionUser(res.user);
        setApiStatus('online');
      })
      .catch(() => {
        setToken(null);
        setAuthToken(null);
        setSessionUser(null);
        setError('SESSION EXPIRED: Re-authenticate to reconnect.');
      })
      .finally(() => setVerifying(false));
  }, [token]);

  async function loadDashboard() {
    try {
      const [mRes, cRes, matchRes, pRes] = await Promise.all([
        apiFetch<{ maps: MapItem[] }>('/admin/maps'),
        apiFetch<{ configs: GameConfigItem[] }>('/admin/game-configs'),
        apiFetch<{ matches: MatchItem[] }>('/matches'),
        apiFetch<{ leaderboard: { id: string; username: string }[] }>('/matches/leaderboard')
      ]);
      setMaps(mRes.maps);
      setConfigs(cRes.configs);
      setMatches(matchRes.matches);
      setServerPlayers(pRes.leaderboard);
      setApiStatus('online');
      if (mRes.maps.length > 0 && !selectedMapId) setSelectedMapId(mRes.maps[0].id);
      if (cRes.configs.length > 0 && !selectedConfigId) setSelectedConfigId(cRes.configs[0].id);
      if (pRes.leaderboard.length > 0 && !assignedHunterId) setAssignedHunterId(pRes.leaderboard[0].id);
    } catch (err) {
      setApiStatus('degraded');
      setError(err instanceof Error ? err.message : 'Failed to sync with backend');
    }
  }

  useEffect(() => {
    if (token && sessionUser) loadDashboard();
  }, [token, sessionUser]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBooting(true);
    setBootStage(['[ctOS] Initializing encrypted handshake...']);

    try {
      const res = await apiFetch<{ token: string; user: SessionUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });

      if (res.user.role !== 'admin') {
        setBooting(false);
        setBootStage([]);
        setError('ACCESS DENIED // Insufficient clearance level.');
        return;
      }

      setBootStage((s) => [...s, `[AUTH] Identity verified: ${res.user.username.toUpperCase()}`]);
      await new Promise((r) => setTimeout(r, 320));
      setBootStage((s) => [...s, '[SYNC] Linking Neon PostGIS & Live Ops grid...']);
      await new Promise((r) => setTimeout(r, 360));
      setBootStage((s) => [...s, '[OK] Clearance GRANTED. Launching Command Center.']);
      await new Promise((r) => setTimeout(r, 300));

      setToken(res.token);
      setSessionUser(res.user);
      setAuthToken(res.token);
    } catch (err) {
      setBootStage([]);
      setError(err instanceof Error ? err.message : 'AUTH FAILURE // Invalid credentials');
    } finally {
      setBooting(false);
    }
  }

  function handleLogout() {
    setToken(null);
    setAuthToken(null);
    setSessionUser(null);
    setBootStage([]);
    setPassword('');
    setError('');
  }

  async function handleCreateMatch(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/admin/matches', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle, map_config_id: selectedMapId, game_config_id: selectedConfigId })
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create match');
    }
  }

  async function handleStartMatch(matchId: string) {
    setError('');
    try {
      await apiFetch(`/admin/matches/${matchId}/start`, {
        method: 'POST',
        body: JSON.stringify({
          assignmentMode,
          assignedHunterUserId: assignmentMode === 'user_assigned' ? assignedHunterId : undefined
        })
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start match');
    }
  }

  // Watch Dogs ctOS Session Verification Splash
  if (verifying) {
    return (
      <div className="ctos-scanlines" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg-base)' }}>
        <div className="ctos-panel ctos-panel-active" style={{ width: 380, padding: 28, textAlign: 'center' }}>
          <Shield size={34} color="var(--cyan)" style={{ marginBottom: 12 }} className="ctos-flicker" />
          <div className="mono" style={{ fontSize: 13, letterSpacing: 2, color: 'var(--cyan)', marginBottom: 14 }}>
            VERIFYING ctOS SESSION...
          </div>
          <div style={{ height: 3, background: 'var(--border-subtle)', overflow: 'hidden' }}>
            <div className="scanbar-fill" style={{ height: '100%', background: 'var(--cyan)' }} />
          </div>
        </div>
      </div>
    );
  }

  // Watch Dogs / DedSec Modern Game Login Screen
  if (!token || !sessionUser) {
    return (
      <div
        className="ctos-scanlines"
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 20,
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        {/* Ambient animated radar ring in background */}
        <div
          style={{
            position: 'fixed',
            width: 680,
            height: 680,
            borderRadius: '50%',
            border: '1px solid rgba(0, 229, 255, 0.08)',
            pointerEvents: 'none',
            display: 'grid',
            placeItems: 'center'
          }}
        >
          <div
            className="radar-sweep"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              background: 'conic-gradient(from 0deg, rgba(0, 229, 255, 0.14), transparent 65deg, transparent 360deg)'
            }}
          />
          <div style={{ width: 440, height: 440, borderRadius: '50%', border: '1px dashed rgba(213, 255, 57, 0.09)' }} />
        </div>

        {/* Corner telemetry readouts */}
        <div className="mono" style={{ position: 'fixed', top: 20, left: 24, fontSize: 11, color: 'var(--text-muted)', letterSpacing: 1 }}>
          <span style={{ color: 'var(--cyan)' }}>ctOS_NET</span> // NODE: DHAKA-1216
          <div style={{ fontSize: 10, marginTop: 2 }}>23.8223° N · 90.3547° E</div>
        </div>
        <div className="mono" style={{ position: 'fixed', top: 20, right: 24, fontSize: 11, color: 'var(--teal)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="pulse-dot" style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--teal)' }} />
          UPLINK READY · {clock}
        </div>
        <div className="mono" style={{ position: 'fixed', bottom: 18, left: 24, fontSize: 10, color: 'var(--text-muted)' }}>
          BUILD v2.4.0 // ENCRYPTION: JWT-HS256 // TLS 1.3
        </div>

        <div className="ctos-panel ctos-panel-active fade-up" style={{ width: '100%', maxWidth: 440, padding: 34, zIndex: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 44, height: 44, display: 'grid', placeItems: 'center', border: '1px solid var(--cyan)', background: 'rgba(0,229,255,0.08)' }}>
                <Shield size={24} color="var(--lime)" className="ctos-flicker" />
              </div>
              <div>
                <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: 2.5, lineHeight: 1 }}>MAN HUNTER</h1>
                <div className="mono" style={{ fontSize: 10, color: 'var(--cyan)', marginTop: 4, letterSpacing: 1.4 }}>
                  TACTICAL COMMAND // ADMIN OS
                </div>
              </div>
            </div>
            <Wifi size={18} color="var(--teal)" />
          </div>

          <div style={{ height: 1, background: 'linear-gradient(90deg, var(--cyan), transparent)', marginBottom: 20, opacity: 0.45 }} />

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1.2 }}>
                OPERATOR IDENTIFIER
              </span>
              <div style={{ position: 'relative' }}>
                <Terminal size={15} color="var(--cyan)" style={{ position: 'absolute', left: 12, top: 13 }} />
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@manhunter.local"
                  style={{ ...inputStyle, paddingLeft: 38 }}
                  autoComplete="username"
                  required
                />
              </div>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1.2 }}>
                ACCESS PASSKEY
              </span>
              <div style={{ position: 'relative' }}>
                <Lock size={15} color="var(--cyan)" style={{ position: 'absolute', left: 12, top: 13 }} />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter passkey"
                  style={{ ...inputStyle, paddingLeft: 38 }}
                  autoComplete="current-password"
                  required
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={booting}
              className="ctos-btn"
              style={{
                ...primaryBtn,
                marginTop: 4,
                padding: '13px 16px',
                fontSize: 14,
                opacity: booting ? 0.75 : 1
              }}
            >
              {booting ? 'ESTABLISHING UPLINK...' : 'BREACH & INITIALIZE SESSION'}
            </button>
          </form>

          {bootStage.length > 0 && (
            <div
              className="mono"
              style={{
                marginTop: 16,
                padding: 12,
                background: 'rgba(0, 0, 0, 0.45)',
                border: '1px solid var(--border-subtle)',
                fontSize: 11,
                lineHeight: 1.7,
                color: 'var(--teal)'
              }}
            >
              {bootStage.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          )}

          {error && (
            <div
              className="mono"
              style={{
                marginTop: 14,
                padding: '10px 12px',
                background: 'rgba(255, 51, 75, 0.12)',
                borderLeft: '3px solid var(--red)',
                color: '#ff9aa6',
                fontSize: 12
              }}
            >
              {error}
            </div>
          )}

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <a href={playerAppUrl} target="_blank" rel="noreferrer" className="mono" style={{ fontSize: 11, color: 'var(--cyan)', textDecoration: 'none' }}>
              → LAUNCH PLAYER TERMINAL
            </a>
            <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>CLEARANCE: LVL-5</span>
          </div>
        </div>
      </div>
    );
  }

  const activeCount = matches.filter((m) => m.status === 'active').length;
  const completedCount = matches.filter((m) => m.status === 'finished').length;
  const onlinePlayers = matches.reduce((acc, m) => acc + (m.player_count || 0), 0);

  return (
    <div className="ctos-scanlines" style={{ display: 'flex', minHeight: '100vh', color: 'var(--text-main)' }}>
      {/* Collapsible Left Tactical Sidebar */}
      <aside
        style={{
          width: collapsed ? 70 : 238,
          background: 'rgba(10, 15, 19, 0.96)',
          borderRight: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          transition: 'width 0.2s ease',
          flexShrink: 0
        }}
      >
        <div style={{ padding: '16px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
          {!collapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <Shield size={20} color="var(--lime)" />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, letterSpacing: 1.5, lineHeight: 1 }}>MAN HUNTER</div>
                <div className="mono" style={{ fontSize: 9, color: 'var(--cyan)', marginTop: 2 }}>ctOS COMMAND</div>
              </div>
            </div>
          )}
          <button onClick={() => setCollapsed((c) => !c)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <nav style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
          <SideItem icon={<Radio size={17} />} label="Live Operations" active={tab === 'live'} collapsed={collapsed} onClick={() => setTab('live')} />
          <SideItem icon={<Activity size={17} />} label="Command Overview" active={tab === 'overview'} collapsed={collapsed} onClick={() => setTab('overview')} />
          <SideItem icon={<Play size={17} />} label="Matches" active={tab === 'matches'} collapsed={collapsed} onClick={() => setTab('matches')} />
          <SideItem icon={<MapIcon size={17} />} label="Arena & Map" active={tab === 'map'} collapsed={collapsed} onClick={() => setTab('map')} />
          <SideItem icon={<Sliders size={17} />} label="Game Rules" active={tab === 'rules'} collapsed={collapsed} onClick={() => setTab('rules')} />
          <SideItem icon={<Users size={17} />} label="Players & Ranks" active={tab === 'players'} collapsed={collapsed} onClick={() => setTab('players')} />
        </nav>

        <div style={{ padding: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {!collapsed && (
            <div style={{ padding: '8px 10px', background: 'var(--bg-elevated)', borderLeft: '2px solid var(--cyan)', fontSize: 11 }}>
              <div className="mono" style={{ color: 'var(--cyan)', fontWeight: 700 }}>{sessionUser.username.toUpperCase()}</div>
              <div className="mono" style={{ fontSize: 9, color: 'var(--text-muted)' }}>SESSION ACTIVE · ADMIN</div>
            </div>
          )}
          <a
            href={playerAppUrl}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 10px',
              background: 'rgba(0, 229, 255, 0.08)',
              border: '1px solid rgba(0, 229, 255, 0.25)',
              color: 'var(--cyan)',
              textDecoration: 'none',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: 0.6
            }}
          >
            <Smartphone size={15} /> {!collapsed && 'PLAYER APP'}
          </a>
          <button
            onClick={handleLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 10px',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: 12,
              letterSpacing: 0.6
            }}
          >
            <LogOut size={15} /> {!collapsed && 'END SESSION'}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <header
          style={{
            height: 58,
            background: 'rgba(10, 15, 19, 0.94)',
            borderBottom: '1px solid var(--border-subtle)',
            padding: '0 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ position: 'relative', width: 300 }}>
            <Search size={14} color="var(--cyan)" style={{ position: 'absolute', left: 10, top: 10 }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="QUERY MATCH CODE, ARENA..."
              style={{ ...inputStyle, padding: '7px 10px 7px 32px', fontSize: 12 }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11, color: apiStatus === 'online' ? 'var(--teal)' : 'var(--amber)' }}>
              <span className="pulse-dot" style={{ width: 8, height: 8, borderRadius: '50%', background: apiStatus === 'online' ? 'var(--teal)' : 'var(--amber)' }} />
              <span className="mono">{apiStatus === 'online' ? 'UPLINK NOMINAL' : 'DEGRADED'}</span>
            </div>
            <div className="mono" style={{ fontSize: 14, color: 'var(--lime)', fontWeight: 700, letterSpacing: 1 }}>
              {clock}
            </div>
          </div>
        </header>

        <main style={{ padding: 18, flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {error && (
            <div className="mono" style={{ background: 'rgba(255,51,75,0.12)', borderLeft: '3px solid var(--red)', padding: '10px 14px', fontSize: 12, color: '#ff9aa6' }}>
              {error}
            </div>
          )}

          {tab === 'live' && <LiveOperationsMap matches={matches} />}

          {tab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
                <KpiCard label="ACTIVE MATCHES" value={activeCount} accent="var(--lime)" />
                <KpiCard label="ONLINE PLAYERS" value={onlinePlayers} accent="var(--cyan)" />
                <KpiCard label="CONFIGURED ARENAS" value={maps.length} accent="var(--text-main)" />
                <KpiCard label="COMPLETED OPS" value={completedCount} accent="var(--teal)" />
              </div>
              <LiveOperationsMap matches={matches} />
            </div>
          )}

          {tab === 'matches' && (
            <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16 }}>
              <form onSubmit={handleCreateMatch} className="ctos-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12, height: 'fit-content' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Plus size={18} color="var(--lime)" />
                  <h3 style={{ margin: 0, fontSize: 15, letterSpacing: 1 }}>DEPLOY NEW MATCH</h3>
                </div>
                <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Match Title" style={inputStyle} required />
                <select value={selectedMapId} onChange={(e) => setSelectedMapId(e.target.value)} style={inputStyle} required>
                  {maps.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.radius_m ? `${m.radius_m}m` : 'Polygon'})</option>
                  ))}
                </select>
                <select value={selectedConfigId} onChange={(e) => setSelectedConfigId(e.target.value)} style={inputStyle} required>
                  {configs.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({Math.round(c.match_duration_sec / 60)}m · {c.max_players}p)</option>
                  ))}
                </select>
                <label style={{ fontSize: 10, color: 'var(--text-muted)' }} className="mono">
                  HUNTER ASSIGNMENT MODE
                  <select value={assignmentMode} onChange={(e) => setAssignmentMode(e.target.value as 'computer_assigned' | 'user_assigned')} style={{ ...inputStyle, marginTop: 4 }}>
                    <option value="computer_assigned">Computer-Assigned (Random)</option>
                    <option value="user_assigned">User-Assigned (Pick Hunter)</option>
                  </select>
                </label>
                {assignmentMode === 'user_assigned' && (
                  <label style={{ fontSize: 10, color: 'var(--red)' }} className="mono">
                    SELECT HUNTER FROM SERVER
                    <select value={assignedHunterId} onChange={(e) => setAssignedHunterId(e.target.value)} style={{ ...inputStyle, marginTop: 4, borderColor: 'var(--red)' }}>
                      {serverPlayers.map((p) => (
                        <option key={p.id} value={p.id}>{p.username}</option>
                      ))}
                    </select>
                  </label>
                )}
                <button type="submit" className="ctos-btn" style={primaryBtn}>CREATE MATCH LOBBY</button>
              </form>

              <div className="ctos-panel" style={{ padding: 20 }}>
                <h3 style={{ marginTop: 0, fontSize: 15, letterSpacing: 1 }}>MATCH OPERATIONS</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: 11 }}>
                      <th style={{ padding: 10 }}>CODE</th>
                      <th style={{ padding: 10 }}>TITLE</th>
                      <th style={{ padding: 10 }}>ARENA</th>
                      <th style={{ padding: 10 }}>PLAYERS</th>
                      <th style={{ padding: 10 }}>STATUS</th>
                      <th style={{ padding: 10 }}>ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matches
                      .filter((m) => m.title.toLowerCase().includes(search.toLowerCase()) || m.code.toLowerCase().includes(search.toLowerCase()))
                      .map((m) => (
                        <tr key={m.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td className="mono" style={{ padding: 10, fontWeight: 700, color: 'var(--lime)' }}>{m.code}</td>
                          <td style={{ padding: 10 }}>{m.title}</td>
                          <td style={{ padding: 10, color: 'var(--text-muted)' }}>{m.map_name}</td>
                          <td className="mono" style={{ padding: 10 }}>{m.player_count}</td>
                          <td className="mono" style={{ padding: 10, fontSize: 11, color: m.status === 'active' ? 'var(--teal)' : 'var(--cyan)' }}>{m.status.toUpperCase()}</td>
                          <td style={{ padding: 10 }}>
                            {m.status === 'lobby' && (
                              <button onClick={() => handleStartMatch(m.id)} className="ctos-btn" style={{ ...primaryBtn, padding: '5px 10px', fontSize: 11 }}>
                                LAUNCH
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'map' && <MapConfigurator savedMaps={maps} onMapSaved={loadDashboard} />}
          {tab === 'rules' && <GameConfigPanel onConfigSaved={loadDashboard} />}
          {tab === 'players' && <PlayersAndLeaderboard />}
        </main>
      </div>
    </div>
  );
}

function SideItem({ icon, label, active, collapsed, onClick }: { icon: React.ReactNode; label: string; active: boolean; collapsed: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        border: 'none',
        borderLeft: active ? '3px solid var(--lime)' : '3px solid transparent',
        background: active ? 'rgba(213, 255, 57, 0.1)' : 'transparent',
        color: active ? 'var(--lime)' : 'var(--text-muted)',
        fontWeight: active ? 700 : 500,
        fontSize: 13,
        letterSpacing: 0.4,
        cursor: 'pointer',
        textAlign: 'left',
        fontFamily: 'Chakra Petch, sans-serif'
      }}
    >
      {icon}
      {!collapsed && <span>{label.toUpperCase()}</span>}
    </button>
  );
}

function KpiCard({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <div className="ctos-panel" style={{ padding: 18 }}>
      <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1 }}>{label}</div>
      <div className="mono" style={{ fontSize: 32, fontWeight: 700, color: accent, marginTop: 6 }}>{value}</div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  border: '1px solid var(--border-subtle)',
  background: 'rgba(7, 10, 13, 0.9)',
  color: 'var(--text-main)',
  fontFamily: 'JetBrains Mono, monospace',
  fontSize: 13
};

const primaryBtn: React.CSSProperties = {
  padding: '10px 14px',
  border: 'none',
  background: 'var(--lime)',
  color: '#070a0d',
  fontWeight: 700,
  cursor: 'pointer',
  letterSpacing: 1
};
