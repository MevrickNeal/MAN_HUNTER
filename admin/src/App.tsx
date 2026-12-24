import { useEffect, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Map as MapIcon,
  Play,
  Plus,
  Radio,
  Search,
  Shield,
  Sliders,
  Smartphone,
  Users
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

type NavTab = 'live' | 'overview' | 'matches' | 'map' | 'rules' | 'players';

export function App() {
  const [token, setAuthToken] = useState<string | null>(getToken());
  const [tab, setTab] = useState<NavTab>('live');
  const [collapsed, setCollapsed] = useState(false);
  const [search, setSearch] = useState('');

  const [email, setEmail] = useState('admin@manhunter.local');
  const [password, setPassword] = useState('admin1234');
  const [error, setError] = useState('');

  const [maps, setMaps] = useState<MapItem[]>([]);
  const [configs, setConfigs] = useState<GameConfigItem[]>([]);
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [newTitle, setNewTitle] = useState('Sector Alpha Survival');
  const [selectedMapId, setSelectedMapId] = useState('');
  const [selectedConfigId, setSelectedConfigId] = useState('');
  const [clock, setClock] = useState(new Date().toLocaleTimeString());

  const playerAppUrl = import.meta.env.VITE_PLAYER_APP_URL || 'https://dist-3s8tpeb95-lians-projects-796940db.vercel.app';

  useEffect(() => {
    const t = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(t);
  }, []);

  async function loadDashboard() {
    try {
      const [mRes, cRes, matchRes] = await Promise.all([
        apiFetch<{ maps: MapItem[] }>('/admin/maps'),
        apiFetch<{ configs: GameConfigItem[] }>('/admin/game-configs'),
        apiFetch<{ matches: MatchItem[] }>('/matches')
      ]);
      setMaps(mRes.maps);
      setConfigs(cRes.configs);
      setMatches(matchRes.matches);
      if (mRes.maps.length > 0 && !selectedMapId) setSelectedMapId(mRes.maps[0].id);
      if (cRes.configs.length > 0 && !selectedConfigId) setSelectedConfigId(cRes.configs[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    }
  }

  useEffect(() => {
    if (token) loadDashboard();
  }, [token]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ token: string; user: { role: string } }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      if (res.user.role !== 'admin') {
        setError('Admin role required');
        return;
      }
      setToken(res.token);
      setAuthToken(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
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
      await apiFetch(`/admin/matches/${matchId}/start`, { method: 'POST' });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start match');
    }
  }

  if (!token) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'radial-gradient(circle at 50% 20%, #1a272e 0%, #101619 70%)', padding: 20 }}>
        <div style={{ width: 420, background: 'rgba(20, 28, 32, 0.95)', border: '1px solid var(--lime)', padding: 32, borderRadius: 16, boxShadow: '0 0 40px rgba(213, 255, 57, 0.08)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Shield size={28} color="var(--lime)" />
              <div>
                <h2 style={{ margin: 0, letterSpacing: 1.5, fontSize: 20 }}>MAN HUNTER</h2>
                <div className="mono" style={{ fontSize: 10, color: 'var(--teal)' }}>REAL-WORLD GPS SURVIVAL OPS</div>
              </div>
            </div>
            <span className="mono" style={{ fontSize: 10, padding: '4px 8px', borderRadius: 4, background: 'rgba(54,191,161,0.15)', color: 'var(--teal)' }}>ONLINE</span>
          </div>
          <p style={{ margin: '0 0 22px', color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.5 }}>
            Authenticate to access Live Operations, Arena & Fence Mapping, Game Rules, and Operative Profiles.
          </p>
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Admin Email" style={inputStyle} />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" style={inputStyle} />
            <button type="submit" style={primaryBtn}>INITIALIZE COMMAND CENTER</button>
            {error && <div style={{ color: 'var(--red)', fontSize: 13 }}>{error}</div>}
          </form>
        </div>
      </div>
    );
  }

  const activeCount = matches.filter((m) => m.status === 'active').length;
  const completedCount = matches.filter((m) => m.status === 'finished').length;
  const onlinePlayers = matches.reduce((acc, m) => acc + (m.player_count || 0), 0);

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-base)', color: 'var(--text-main)' }}>
      {/* Collapsible Left Sidebar */}
      <aside style={{ width: collapsed ? 68 : 230, background: 'var(--bg-panel)', borderRight: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', transition: 'width 0.2s ease', flexShrink: 0 }}>
        <div style={{ padding: '16px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)' }}>
          {!collapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={20} color="var(--lime)" />
              <span style={{ fontWeight: 800, fontSize: 14, letterSpacing: 1 }}>MAN HUNTER</span>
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
          <a href={playerAppUrl} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 8, background: 'var(--bg-elevated)', color: 'var(--teal)', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
            <Smartphone size={16} /> {!collapsed && 'Player App View'}
          </a>
          <button onClick={() => { setToken(null); setAuthToken(null); }} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 8, background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 13 }}>
            <LogOut size={16} /> {!collapsed && 'Logout'}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Top Tactical Bar */}
        <header style={{ height: 56, background: 'var(--bg-panel)', borderBottom: '1px solid var(--border-subtle)', padding: '0 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ position: 'relative', width: 280 }}>
            <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: 10 }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search match code, arena..."
              style={{ width: '100%', padding: '7px 10px 7px 30px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--bg-base)', color: 'var(--text-main)', fontSize: 12 }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--teal)' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--teal)' }} />
              <span className="mono">API NOMINAL</span>
            </div>
            <div className="mono" style={{ fontSize: 13, color: 'var(--lime)', fontWeight: 700 }}>{clock}</div>
          </div>
        </header>

        <main style={{ padding: 18, flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {error && <div style={{ background: 'rgba(239,68,68,0.15)', border: '1px solid var(--red)', padding: 10, borderRadius: 8, fontSize: 13, color: '#fca5a5' }}>{error}</div>}

          {tab === 'live' && <LiveOperationsMap matches={matches} />}

          {tab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
                <KpiCard label="ACTIVE MATCHES" value={activeCount} accent="var(--lime)" />
                <KpiCard label="ONLINE PLAYERS" value={onlinePlayers} accent="var(--teal)" />
                <KpiCard label="CONFIGURED ARENAS" value={maps.length} accent="var(--text-main)" />
                <KpiCard label="COMPLETED MATCHES" value={completedCount} accent="var(--text-muted)" />
              </div>
              <LiveOperationsMap matches={matches} />
            </div>
          )}

          {tab === 'matches' && (
            <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16 }}>
              <form onSubmit={handleCreateMatch} style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)', padding: 18, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 12, height: 'fit-content' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Plus size={18} color="var(--lime)" />
                  <h3 style={{ margin: 0, fontSize: 15 }}>Deploy New Match</h3>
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
                <button type="submit" style={primaryBtn}>CREATE MATCH LOBBY</button>
              </form>

              <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)', padding: 18, borderRadius: 12 }}>
                <h3 style={{ marginTop: 0, fontSize: 15 }}>Match Operations</h3>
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
                          <td className="mono" style={{ padding: 10, fontSize: 11, color: m.status === 'active' ? 'var(--teal)' : 'var(--text-muted)' }}>{m.status.toUpperCase()}</td>
                          <td style={{ padding: 10 }}>
                            {m.status === 'lobby' && (
                              <button onClick={() => handleStartMatch(m.id)} style={{ ...primaryBtn, padding: '5px 10px', fontSize: 11 }}>
                                START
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

          {tab === 'map' && <MapConfigurator onMapSaved={loadDashboard} />}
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
        borderRadius: 8,
        border: 'none',
        background: active ? 'rgba(213, 255, 57, 0.12)' : 'transparent',
        color: active ? 'var(--lime)' : 'var(--text-muted)',
        fontWeight: active ? 700 : 500,
        fontSize: 13,
        cursor: 'pointer',
        textAlign: 'left'
      }}
    >
      {icon}
      {!collapsed && <span>{label}</span>}
    </button>
  );
}

function KpiCard({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 16 }}>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.6 }}>{label}</div>
      <div className="mono" style={{ fontSize: 28, fontWeight: 800, color: accent, marginTop: 6 }}>{value}</div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 11px',
  borderRadius: 8,
  border: '1px solid var(--border-subtle)',
  background: 'var(--bg-base)',
  color: 'var(--text-main)'
};

const primaryBtn: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--lime)',
  color: '#101619',
  fontWeight: 800,
  cursor: 'pointer',
  letterSpacing: 0.5
};
