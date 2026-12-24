import { useState } from 'react';
import { Sliders, Save } from 'lucide-react';
import { apiFetch } from '../api';

interface GameConfigPanelProps {
  onConfigSaved: () => void;
}

export function GameConfigPanel({ onConfigSaved }: GameConfigPanelProps) {
  const [name, setName] = useState('Standard Infection Mode');
  const [assignmentMode, setAssignmentMode] = useState<'computer_assigned' | 'user_assigned'>('computer_assigned');
  const [maxPlayers, setMaxPlayers] = useState(10);
  const [matchDurationMin, setMatchDurationMin] = useState(40);
  const [survivorHp, setSurvivorHp] = useState(100);
  const [hunterHp, setHunterHp] = useState(200);
  const [captureRadiusM, setCaptureRadiusM] = useState(5);
  const [captureDurationSec, setCaptureDurationSec] = useState(3);
  const [abilitySlots, setAbilitySlots] = useState(2);
  const [abilityRespawnSec, setAbilityRespawnSec] = useState(120);
  const [hunterLockMin, setHunterLockMin] = useState(2);
  const [hunterStartToleranceM, setHunterStartToleranceM] = useState(15);
  const [hunterLockDmgPerMin, setHunterLockDmgPerMin] = useState(10);
  const [hunterRadarSec, setHunterRadarSec] = useState(60);
  const [gpsAlertSec, setGpsAlertSec] = useState(15);
  const [gpsGraceMin, setGpsGraceMin] = useState(2);
  const [gpsElimMin, setGpsElimMin] = useState(3);
  const [proximityRadioM, setProximityRadioM] = useState(100);
  const [healthPickupM, setHealthPickupM] = useState(5);
  const [redZoneDmg, setRedZoneDmg] = useState(5);
  const [finalZoneDmg, setFinalZoneDmg] = useState(1);
  const [shrinkSchedule, setShrinkSchedule] = useState('600, 1200, 1800, 2100');
  const [capturePoints, setCapturePoints] = useState(250);
  const [winBonusPoints, setWinBonusPoints] = useState(300);
  const [mvpBonusCoins, setMvpBonusCoins] = useState(500);
  const [matchCoinsReward, setMatchCoinsReward] = useState(150);
  const [status, setStatus] = useState('');

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setStatus('Saving...');
    try {
      const scheduleArr = shrinkSchedule
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n) && n > 0);

      await apiFetch('/admin/game-configs', {
        method: 'POST',
        body: JSON.stringify({
          name,
          max_players: maxPlayers,
          match_duration_sec: matchDurationMin * 60,
          survivor_hp: survivorHp,
          hunter_hp: hunterHp,
          hunter_capture_radius_m: captureRadiusM,
          capture_duration_sec: captureDurationSec,
          ability_slots: abilitySlots,
          ability_respawn_sec: abilityRespawnSec,
          hunter_starting_lock_sec: hunterLockMin * 60,
          hunter_start_tolerance_m: hunterStartToleranceM,
          hunter_lock_damage_per_min: hunterLockDmgPerMin,
          hunter_radar_interval_sec: hunterRadarSec,
          gps_reconnect_alert_sec: gpsAlertSec,
          gps_grace_period_sec: gpsGraceMin * 60,
          gps_elimination_sec: gpsElimMin * 60,
          hunter_proximity_radio_m: proximityRadioM,
          health_pickup_radius_m: healthPickupM,
          red_zone_damage_per_min: redZoneDmg,
          final_zone_damage_per_min: finalZoneDmg,
          zone_shrink_count: 4,
          shrink_schedule_sec: scheduleArr.length === 4 ? scheduleArr : [600, 1200, 1800, 2100]
        })
      });
      setStatus('Game rules preset saved!');
      onConfigSaved();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to save rules');
    }
  }

  return (
    <form onSubmit={handleSave} style={{ background: '#0f1623', border: '1px solid #1e293b', padding: 20, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sliders size={18} color="#D5FF39" />
          <h3 style={{ margin: 0, fontSize: 16 }}>Game Mode Creator & Rules</h3>
        </div>
        <button type="submit" style={btnStyle}>
          <Save size={15} /> Save Game Mode
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button
          type="button"
          onClick={() => setAssignmentMode('computer_assigned')}
          style={{
            padding: '12px',
            borderRadius: 8,
            border: assignmentMode === 'computer_assigned' ? '1px solid #D5FF39' : '1px solid #334155',
            background: assignmentMode === 'computer_assigned' ? 'rgba(213,255,57,0.12)' : '#0b1120',
            color: assignmentMode === 'computer_assigned' ? '#D5FF39' : '#94a3b8',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          COMPUTER-ASSIGNED HUNTER (Random on Ready)
        </button>
        <button
          type="button"
          onClick={() => setAssignmentMode('user_assigned')}
          style={{
            padding: '12px',
            borderRadius: 8,
            border: assignmentMode === 'user_assigned' ? '1px solid #FF334B' : '1px solid #334155',
            background: assignmentMode === 'user_assigned' ? 'rgba(255,51,75,0.14)' : '#0b1120',
            color: assignmentMode === 'user_assigned' ? '#FF334B' : '#94a3b8',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          USER-ASSIGNED HUNTER (Admin Picks from Server)
        </button>
      </div>

      {status && <div style={{ fontSize: 13, color: '#38bdf8' }}>{status}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
        <Field label="Preset Name" value={name} onChange={setName} type="text" />
        <Field label="Max Players" value={maxPlayers} onChange={(v) => setMaxPlayers(Number(v))} />
        <Field label="Match Duration (min)" value={matchDurationMin} onChange={(v) => setMatchDurationMin(Number(v))} />
        <Field label="Survivor HP" value={survivorHp} onChange={(v) => setSurvivorHp(Number(v))} />
        <Field label="Hunter HP" value={hunterHp} onChange={(v) => setHunterHp(Number(v))} />
        <Field label="Capture Radius (m)" value={captureRadiusM} onChange={(v) => setCaptureRadiusM(Number(v))} />
        <Field label="Capture Duration (sec)" value={captureDurationSec} onChange={(v) => setCaptureDurationSec(Number(v))} />
        <Field label="Ability Slots" value={abilitySlots} onChange={(v) => setAbilitySlots(Number(v))} />
        <Field label="Ability Respawn (sec)" value={abilityRespawnSec} onChange={(v) => setAbilityRespawnSec(Number(v))} />
        <Field label="Hunter Start Lock (min)" value={hunterLockMin} onChange={(v) => setHunterLockMin(Number(v))} />
        <Field label="Hunter Start Tolerance (m)" value={hunterStartToleranceM} onChange={(v) => setHunterStartToleranceM(Number(v))} />
        <Field label="Hunter Lock Dmg (HP/min)" value={hunterLockDmgPerMin} onChange={(v) => setHunterLockDmgPerMin(Number(v))} />
        <Field label="Hunter Radar Interval (sec)" value={hunterRadarSec} onChange={(v) => setHunterRadarSec(Number(v))} />
        <Field label="GPS Reconnect Alert (sec)" value={gpsAlertSec} onChange={(v) => setGpsAlertSec(Number(v))} />
        <Field label="GPS Grace Period (min)" value={gpsGraceMin} onChange={(v) => setGpsGraceMin(Number(v))} />
        <Field label="GPS Elimination (min)" value={gpsElimMin} onChange={(v) => setGpsElimMin(Number(v))} />
        <Field label="Proximity Radio (m)" value={proximityRadioM} onChange={(v) => setProximityRadioM(Number(v))} />
        <Field label="Health Pickup Radius (m)" value={healthPickupM} onChange={(v) => setHealthPickupM(Number(v))} />
        <Field label="Red Zone Dmg (HP/min)" value={redZoneDmg} onChange={(v) => setRedZoneDmg(Number(v))} />
        <Field label="Final Zone Dmg (HP/min)" value={finalZoneDmg} onChange={(v) => setFinalZoneDmg(Number(v))} />
        <Field label="4 Shrink Times (sec, comma)" value={shrinkSchedule} onChange={setShrinkSchedule} type="text" />
        <Field label="Capture Reward (pts)" value={capturePoints} onChange={(v) => setCapturePoints(Number(v))} />
        <Field label="Victory Bonus (pts)" value={winBonusPoints} onChange={(v) => setWinBonusPoints(Number(v))} />
        <Field label="Match Completion (coins)" value={matchCoinsReward} onChange={(v) => setMatchCoinsReward(Number(v))} />
        <Field label="MVP Bonus (coins)" value={mvpBonusCoins} onChange={(v) => setMvpBonusCoins(Number(v))} />
      </div>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'number'
}: {
  label: string;
  value: string | number;
  onChange: (val: string) => void;
  type?: string;
}) {
  return (
    <label style={{ fontSize: 12, color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          padding: '8px 10px',
          borderRadius: 8,
          border: '1px solid #334155',
          background: '#0b1120',
          color: '#f8fafc'
        }}
      />
    </label>
  );
}

const btnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '9px 14px',
  borderRadius: 8,
  border: 'none',
  background: 'linear-gradient(135deg, #ef4444, #b91c1c)',
  color: '#fff',
  fontWeight: 600,
  cursor: 'pointer'
};
