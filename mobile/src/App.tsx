import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { apiFetch, getToken, setToken, uploadAvatar } from './api';
import { startGpsWatch, stopGpsWatch } from './services/gps';
import { joinVoiceChannel, leaveVoiceChannel } from './services/voice';
import { LiveMap } from './components/LiveMap';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000';

interface MatchSummary {
  id: string;
  code: string;
  title: string;
  status: string;
  map_name: string;
  center_lat: number;
  center_lng: number;
  meeting_point_lat: number;
  meeting_point_lng: number;
  player_count: number;
}

interface LeaderboardEntry {
  id: string;
  username: string;
  total_matches: number;
  total_wins: number;
  total_score: number;
}

export function App() {
  const [token, setAuthToken] = useState<string | null>(getToken());
  const [tab, setTab] = useState<'play' | 'leaderboard' | 'history'>('play');
  const [email, setEmail] = useState('alex@manhunter.local');
  const [password, setPassword] = useState('player1234');
  const [error, setError] = useState('');

  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatch, setActiveMatch] = useState<MatchSummary | null>(null);
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracyM: number } | null>(null);
  const [atMeeting, setAtMeeting] = useState<boolean | null>(null);
  const [distanceM, setDistanceM] = useState<number | null>(null);

  const [alertMsg, setAlertMsg] = useState<string>('');
  const [tickData, setTickData] = useState<{ remainingSec: number; currentShrinkStage: number; players: any[] } | null>(null);
  const [voiceActive, setVoiceActive] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [history, setHistory] = useState<any[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const watchIdRef = useRef<string>('');

  async function loadMatches() {
    try {
      const res = await apiFetch<{ matches: MatchSummary[] }>('/matches');
      setMatches(res.matches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load matches');
    }
  }

  useEffect(() => {
    if (!token) return;
    loadMatches();
    const s = io(SOCKET_URL, { auth: { token } });
    s.on('match:started', (data) => {
      setAlertMsg(`MATCH STARTED! Hunter is ${data.hunter.username}`);
    });
    s.on('match:tick', (data) => setTickData(data));
    s.on('alert:hunter_proximity', (data) => setAlertMsg(`WARNING: Hunter within ${data.distanceM}m!`));
    s.on('alert:gps_lost', () => setAlertMsg('GPS SIGNAL LOST! Reconnect immediately.'));
    s.on('match:ended', (data) => setAlertMsg(`MATCH ENDED! Winner: ${data.winnerTeam.toUpperCase()}`));
    socketRef.current = s;

    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      setToken(res.token);
      setAuthToken(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  }

  async function handleJoinMatch(m: MatchSummary) {
    setError('');
    try {
      await apiFetch(`/matches/${m.id}/join`, { method: 'POST' });
      setActiveMatch(m);
      socketRef.current?.emit('match:join_room', m.id);

      watchIdRef.current = await startGpsWatch(
        async (fix) => {
          setGps(fix);
          socketRef.current?.emit('gps:update', { matchId: m.id, ...fix });
          try {
            const r = await apiFetch<{ atMeetingPoint: boolean; distanceToMeetingM: number }>(`/matches/${m.id}/gps`, {
              method: 'POST',
              body: JSON.stringify(fix)
            });
            setAtMeeting(r.atMeetingPoint);
            setDistanceM(r.distanceToMeetingM);
          } catch {
            // ignore transient network errors during watch
          }
        },
        (msg) => setError(msg)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join match');
    }
  }

  async function toggleVoice(channel: 'team' | 'proximity') {
    if (!activeMatch) return;
    if (voiceActive === channel) {
      await leaveVoiceChannel();
      setVoiceActive(null);
    } else {
      try {
        await joinVoiceChannel(activeMatch.id, channel);
        setVoiceActive(channel);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Voice connection failed');
      }
    }
  }

  async function loadLeaderboard() {
    const res = await apiFetch<{ leaderboard: LeaderboardEntry[] }>('/matches/leaderboard');
    setLeaderboard(res.leaderboard);
  }

  async function loadHistory() {
    const res = await apiFetch<{ history: any[] }>('/matches/history/me');
    setHistory(res.history);
  }

  if (!token) {
    return (
      <div style={{ maxWidth: 380, margin: '60px auto', padding: 20, background: '#111827', borderRadius: 12 }}>
        <h2 style={{ marginTop: 0 }}>MAN HUNTER — Player</h2>
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" style={inputStyle} />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" style={inputStyle} />
          <button type="submit" style={btnStyle}>Sign In</button>
          {error && <div style={{ color: '#fca5a5', fontSize: 13 }}>{error}</div>}
        </form>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 480, margin: '0 auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 18 }}>MAN HUNTER</strong>
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={() => setTab('play')} style={tabBtn(tab === 'play')}>Play</button>
          <button onClick={() => { setTab('leaderboard'); loadLeaderboard(); }} style={tabBtn(tab === 'leaderboard')}>Ranks</button>
          <button onClick={() => { setTab('history'); loadHistory(); }} style={tabBtn(tab === 'history')}>History</button>
          <button onClick={() => { stopGpsWatch(watchIdRef.current); setToken(null); setAuthToken(null); }} style={tabBtn(false)}>Exit</button>
        </div>
      </header>

      {error && <div style={{ background: '#7f1d1d', padding: 10, borderRadius: 8, fontSize: 13 }}>{error}</div>}
      {alertMsg && <div style={{ background: '#991b1b', padding: 10, borderRadius: 8, fontWeight: 700 }}>{alertMsg}</div>}

      {tab === 'play' && !activeMatch && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: 13, color: '#9ca3af' }}>
            Upload Profile Photo:
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) await uploadAvatar(file);
              }}
              style={{ display: 'block', marginTop: 4 }}
            />
          </label>
          <h3 style={{ margin: '6px 0' }}>Available Matches</h3>
          {matches.map((m) => (
            <div key={m.id} style={{ background: '#111827', padding: 12, borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{m.title} ({m.code})</div>
                <div style={{ fontSize: 12, color: '#9ca3af' }}>{m.map_name} · {m.player_count} players · {m.status}</div>
              </div>
              <button onClick={() => handleJoinMatch(m)} style={btnStyle}>Join</button>
            </div>
          ))}
        </div>
      )}

      {tab === 'play' && activeMatch && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ background: '#111827', padding: 12, borderRadius: 10, display: 'flex', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontWeight: 700 }}>{activeMatch.title}</div>
              <div style={{ fontSize: 12, color: '#9ca3af' }}>
                {distanceM != null ? `${distanceM}m from meeting point` : 'Acquiring GPS...'}
                {atMeeting ? ' (READY)' : ''}
              </div>
            </div>
            {tickData && (
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700 }}>{Math.floor(tickData.remainingSec / 60)}m {tickData.remainingSec % 60}s</div>
                <div style={{ fontSize: 12, color: '#fca5a5' }}>Shrink {tickData.currentShrinkStage}/4</div>
              </div>
            )}
          </div>

          <LiveMap
            centerLat={activeMatch.center_lat}
            centerLng={activeMatch.center_lng}
            playerLat={gps?.lat ?? null}
            playerLng={gps?.lng ?? null}
            meetingLat={activeMatch.meeting_point_lat}
            meetingLng={activeMatch.meeting_point_lng}
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button onClick={() => toggleVoice('team')} style={{ ...btnStyle, background: voiceActive === 'team' ? '#16a34a' : '#1f2937' }}>
              {voiceActive === 'team' ? 'Leave Team Voice' : 'Team Voice'}
            </button>
            <button onClick={() => toggleVoice('proximity')} style={{ ...btnStyle, background: voiceActive === 'proximity' ? '#d97706' : '#1f2937' }}>
              {voiceActive === 'proximity' ? 'Leave Radio' : 'Hunter Radio'}
            </button>
          </div>
        </div>
      )}

      {tab === 'leaderboard' && (
        <div style={{ background: '#111827', padding: 12, borderRadius: 10 }}>
          <h3 style={{ marginTop: 0 }}>Global Leaderboard</h3>
          {leaderboard.map((u, idx) => (
            <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #1f2937' }}>
              <span>#{idx + 1} {u.username}</span>
              <span>{u.total_score} pts ({u.total_wins}W)</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'history' && (
        <div style={{ background: '#111827', padding: 12, borderRadius: 10 }}>
          <h3 style={{ marginTop: 0 }}>Match History</h3>
          {history.map((h) => (
            <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #1f2937', fontSize: 13 }}>
              <span>{h.title} ({h.role ?? 'player'})</span>
              <span>{h.score} pts {h.is_mvp ? '★ MVP' : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '10px',
  borderRadius: 8,
  border: '1px solid #374151',
  background: '#1f2937',
  color: '#fff'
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

const tabBtn = (active: boolean): React.CSSProperties => ({
  padding: '6px 10px',
  borderRadius: 6,
  border: 'none',
  background: active ? '#dc2626' : '#1f2937',
  color: '#fff',
  fontSize: 12,
  cursor: 'pointer'
});
