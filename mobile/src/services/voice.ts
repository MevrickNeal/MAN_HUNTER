import { RemoteTrack, Room, RoomEvent, Track } from 'livekit-client';
import { apiFetch } from '../api';

let activeRoom: Room | null = null;
const attachedAudioElements = new Map<string, HTMLMediaElement>();

function detachAllAudio() {
  attachedAudioElements.forEach((el) => {
    el.pause();
    el.remove();
  });
  attachedAudioElements.clear();
}

export async function joinVoiceChannel(matchId: string, channel: 'team' | 'proximity'): Promise<Room> {
  if (activeRoom) {
    await leaveVoiceChannel();
  }

  const { token, url } = await apiFetch<{ token: string; url: string }>(`/matches/${matchId}/voice-token`, {
    method: 'POST',
    body: JSON.stringify({ channel })
  });

  if (!url || url.includes('your-livekit-host')) {
    throw new Error('Voice server not configured yet (set LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET in backend Vercel env).');
  }

  const room = new Room({ adaptiveStream: true, dynacast: true });

  room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
    if (track.kind === Track.Kind.Audio) {
      const el = track.attach();
      el.autoplay = true;
      el.style.display = 'none';
      document.body.appendChild(el);
      if (track.sid) attachedAudioElements.set(track.sid, el);
    }
  });

  room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
    if (track.kind === Track.Kind.Audio) {
      track.detach().forEach((el) => el.remove());
      if (track.sid) attachedAudioElements.delete(track.sid);
    }
  });

  room.on(RoomEvent.Disconnected, () => {
    detachAllAudio();
    activeRoom = null;
  });

  await room.connect(url, token);
  await room.localParticipant.setMicrophoneEnabled(true);
  activeRoom = room;
  return room;
}

export async function setMicMuted(muted: boolean): Promise<void> {
  if (!activeRoom) return;
  await activeRoom.localParticipant.setMicrophoneEnabled(!muted);
}

export async function leaveVoiceChannel() {
  detachAllAudio();
  if (activeRoom) {
    await activeRoom.disconnect();
    activeRoom = null;
  }
}
