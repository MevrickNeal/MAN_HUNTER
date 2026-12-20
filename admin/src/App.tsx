import { useEffect, useState } from 'react';
import { apiFetch, getToken, setToken } from './api';
import { MapConfigurator } from './components/MapConfigurator';

interface MapItem {
  id: string;
  name: string;
  center_lat: number;
  center_lng: number;
  radius_m: number | null;
}

interface MatchItem {
  id: string;
  code: string;
  title: string;
  status: string;
  map_name: string;
  player_count: number;
}

export function App() {
  const [token, setAuthToken] = useState<string | null>(getToken());
  const [email, setEmail] = useState('admin@manhunter.local');
  const [password, setPassword] = useState('admin1234');
  const [error, setError] = useState('');

  const [maps, setMaps] = useState<MapItem[]>([]);
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [newTitle, setNewTitle] = useState('Weekend Park Hunt');
  const [selectedMapId, setSelectedMapId] = useState('');

  async function loadDashboard() {
    try {
      const [mRes, matchRes] = await Promise.all([
        apiFetch<{ maps: MapItem[] }>('/admin/maps'),
        apiFetch<{ matches: MatchItem[] }>('/matches')
      ]);
      setMaps(mRes.maps);
      setMatches(matchRes.matches);
      if (mRes.maps.length > 0 && !selectedMapId) {
        setSelectedMapId(mRes.maps[0].id);
      }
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
        body: JSON.stringify({ title: newTitle, map_config_id: selectedMapId })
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
      <div style={{ maxWidth: 400, margin: '80px auto', background: '#111827', padding: 24, borderRadius: 12 }}>
        <h2 style={{ marginTop: 0 }}>MAN HUNTER — Admin Login</h2>
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Admin Email" style={inputStyle} />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" style={inputStyle} />
          <button type="submit" style={btnStyle}>Sign In</button>
          {error && <div style={{ color: '#fca5a5', fontSize: 13 }}>{error}</div>}
        </form>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>MAN HUNTER — Admin Command</h1>
          <p style={{ margin: 0, color: '#9ca3af', fontSize: 14 }}>Real-World GPS Multiplayer Survival Control</p>
        </div>
        <button
          onClick={() => {
            setToken(null);
            setAuthToken(null);
          }}
          style={{ ...btnStyle, background: '#374151' }}
        >
          Logout
        </button>
      </header>

      {error && <div style={{ background: '#7f1d1d', padding: 12, borderRadius: 8 }}>{error}</div>}

      <MapConfigurator onMapSaved={loadDashboard} />

      <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 16 }}>
        <form onSubmit={handleCreateMatch} style={{ background: '#111827', padding: 16, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Create Match</h3>
          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Match Title" style={inputStyle} required />
          <select value={selectedMapId} onChange={(e) => setSelectedMapId(e.target.value)} style={inputStyle} required>
            {maps.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.radius_m ? `${m.radius_m}m` : 'Polygon'})
              </option>
            ))}
          </select>
          <button type="submit" style={btnStyle}>Create Match Lobby</button>
        </form>

        <div style={{ background: '#111827', padding: 16, borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>Matches</h3>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #374151', color: '#9ca3af' }}>
                <th style={{ padding: 8 }}>Code</th>
                <th style={{ padding: 8 }}>Title</th>
                <th style={{ padding: 8 }}>Map</th>
                <th style={{ padding: 8 }}>Players</th>
                <th style={{ padding: 8 }}>Status</th>
                <th style={{ padding: 8 }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
                <tr key={m.id} style={{ borderBottom: '1px solid #1f2937' }}>
                  <td style={{ padding: 8, fontWeight: 600 }}>{m.code}</td>
                  <td style={{ padding: 8 }}>{m.title}</td>
                  <td style={{ padding: 8 }}>{m.map_name}</td>
                  <td style={{ padding: 8 }}>{m.player_count}</td>
                  <td style={{ padding: 8 }}>{m.status}</td>
                  <td style={{ padding: 8 }}>
                    {m.status === 'lobby' && (
                      <button onClick={() => handleStartMatch(m.id)} style={{ ...btnStyle, padding: '6px 10px', fontSize: 12 }}>
                        Start Match
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 6,
  border: '1px solid #374151',
  background: '#1f2937',
  color: '#f9fafb',
  boxSizing: 'border-box'
};

const btnStyle: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  border: 'none',
  background: '#dc2626',
  color: '#fff',
  fontWeight: 600,
  cursor: 'pointer'
};
