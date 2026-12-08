// One device: joins a pairing code, does the WebRTC handshake through the signal server, then exchanges memory.
import { RTCPeerConnection } from 'werift';
const [code, name] = [process.argv[2], process.argv[3] ?? 'peer'];
const ws = new WebSocket(`ws://127.0.0.1:${process.env.SIG_PORT ?? 47870}/join/${code}`);
const pc = new RTCPeerConnection({ iceServers: [] });
const send = (o: unknown) => ws.send(JSON.stringify(o));
const done = (m: string) => { console.log(`${name}: ${m}`); setTimeout(() => process.exit(0), 200); };
const wire = (ch: any) => {
  ch.onMessage.subscribe((m: Buffer) => done(`got ${m.toString()}`));
  ch.stateChanged.subscribe((s: string) => { if (s === 'open') ch.send(JSON.stringify({ from: name, shared: ['principle: stop servers by PID'] })); });
};
pc.onDataChannel.subscribe(wire);
ws.onmessage = async (e) => {
  const m = JSON.parse(String(e.data));
  if (m.type === 'ready' && m.initiator) {
    wire(pc.createDataChannel('memory'));
    await pc.setLocalDescription(await pc.createOffer()); await new Promise((r) => setTimeout(r, 400));
    send({ type: 'offer', sdp: pc.localDescription });
  } else if (m.type === 'offer') {
    await pc.setRemoteDescription(m.sdp); await pc.setLocalDescription(await pc.createAnswer());
    await new Promise((r) => setTimeout(r, 400)); send({ type: 'answer', sdp: pc.localDescription });
  } else if (m.type === 'answer') await pc.setRemoteDescription(m.sdp);
};
ws.onclose = (e) => { if (e.code >= 4000) done(`refused: ${e.reason}`); };
setTimeout(() => done('timeout'), 20_000);
