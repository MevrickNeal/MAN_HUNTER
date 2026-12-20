import { Room, RoomEvent } from 'livekit-client';
import { apiFetch } from '../api';

let activeRoom: Room | null = null;

export async function joinVoiceChannel(matchId: string, channel: 'team' | 'proximity'): Promise<Room> {
  if (activeRoom) {
    await activeRoom.disconnect();
    activeRoom = null;
  }

  const { token, url } = await apiFetch<{ token: string; url: string }>(`/matches/${matchId}/voice-token`, {
    method: 'POST',
    body: JSON.stringify({ channel })
  });

  const room = new Room();
  room.on(RoomEvent.Disconnected, () => {
    activeRoom = null;
  });

  await room.connect(url, token);
  await room.localParticipant.setMicrophoneEnabled(true);
  activeRoom = room;
  return room;
}

export async function leaveVoiceChannel() {
  if (activeRoom) {
    await activeRoom.disconnect();
    activeRoom = null;
  }
}
