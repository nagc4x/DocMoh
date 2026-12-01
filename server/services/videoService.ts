export interface VideoRoomResult {
  configured: boolean;
  provider: string;
  roomId: string;
  roomUrl: string | null;
  meetingToken: string | null;
  status: 'scheduled' | 'waiting_room' | 'active' | 'ended' | 'integration_required';
  message: string;
}

/**
 * Managed WebRTC adapter (Daily.co REST API when VIDEO_PROVIDER=daily & DAILY_API_KEY are configured).
 * Never fabricates a working third-party call when credentials are absent.
 */
export async function createOrGetVideoSession(
  appointmentId: number,
  participantName: string,
  isOwner: boolean,
): Promise<VideoRoomResult> {
  const provider = (process.env.VIDEO_PROVIDER ?? 'none').trim().toLowerCase();
  const dailyKey = process.env.DAILY_API_KEY?.trim();
  const roomName = `docmoh-consult-${appointmentId}`;

  if (provider === 'daily' && dailyKey) {
    try {
      // Check or create private Daily room (recording disabled by default)
      const roomRes = await fetch('https://api.daily.co/v1/rooms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dailyKey}`,
        },
        body: JSON.stringify({
          name: roomName,
          privacy: 'private',
          properties: {
            exp: Math.floor(Date.now() / 1000) + 3600,
            enable_chat: true,
            enable_recording: false,
            start_audio_off: false,
            start_video_off: false,
          },
        }),
      });

      let roomUrl: string | null = null;
      if (roomRes.ok) {
        const roomData = (await roomRes.json()) as { url?: string };
        roomUrl = roomData.url ?? null;
      } else {
        const getRes = await fetch(`https://api.daily.co/v1/rooms/${roomName}`, {
          headers: { Authorization: `Bearer ${dailyKey}` },
        });
        if (getRes.ok) {
          const existing = (await getRes.json()) as { url?: string };
          roomUrl = existing.url ?? null;
        }
      }

      if (!roomUrl) {
        throw new Error('Daily API did not return a room URL.');
      }

      const tokenRes = await fetch('https://api.daily.co/v1/meeting-tokens', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dailyKey}`,
        },
        body: JSON.stringify({
          properties: {
            room_name: roomName,
            user_name: participantName,
            is_owner: isOwner,
            exp: Math.floor(Date.now() / 1000) + 3600,
          },
        }),
      });

      if (!tokenRes.ok) {
        throw new Error('Failed to mint short-lived Daily meeting token.');
      }
      const tokenData = (await tokenRes.json()) as { token?: string };

      return {
        configured: true,
        provider: 'daily',
        roomId: roomName,
        roomUrl,
        meetingToken: tokenData.token ?? null,
        status: 'active',
        message: 'Private encrypted Daily video session ready.',
      };
    } catch (err) {
      return {
        configured: false,
        provider: 'daily',
        roomId: roomName,
        roomUrl: null,
        meetingToken: null,
        status: 'integration_required',
        message:
          err instanceof Error
            ? `Daily video provider error: ${err.message}`
            : 'Unable to initialize Daily video room.',
      };
    }
  }

  return {
    configured: false,
    provider: 'none',
    roomId: roomName,
    roomUrl: null,
    meetingToken: null,
    status: 'integration_required',
    message:
      'External WebRTC video provider is not configured. Set VIDEO_PROVIDER=daily and DAILY_API_KEY in your server environment variables to enable live remote video calls. Local camera/mic readiness preview and clinical consultation notes remain available.',
  };
}
