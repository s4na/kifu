export function connectionConfig(fetchServers: () => Promise<RTCIceServer[]>) {
  let servers: RTCIceServer[] = [];
  let refreshAt = 0;
  return async (relay: boolean, stun?: string): Promise<RTCConfiguration> => {
    if (relay === false) return { iceServers: stun ? [{ urls: stun }] : [] };
    if (relay !== true) throw Error("Missing relay policy");
    if (Date.now() >= refreshAt) {
      servers = await fetchServers();
      if (!servers.length) throw Error("TURN unavailable");
      // Credentials last 12 hours. Refresh before creating later peer connections.
      refreshAt = Date.now() + 10 * 3600_000;
    }
    return { iceTransportPolicy: "relay", iceServers: servers };
  };
}
