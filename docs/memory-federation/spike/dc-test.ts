// Spike: can Bun open a WebRTC data channel with werift (pure TypeScript)? Two peers, local signalling by hand.
import { RTCPeerConnection } from 'werift';
const t0 = Date.now();
const a = new RTCPeerConnection({ iceServers: [] });
const b = new RTCPeerConnection({ iceServers: [] });
const got = new Promise<string>((resolve) => {
  b.onDataChannel.subscribe((ch) => ch.onMessage.subscribe((m) => resolve(m.toString())));
});
const ch = a.createDataChannel('memory');
ch.stateChanged.subscribe((s) => { if (s === 'open') ch.send(JSON.stringify({ tier: 'principle', note: 'hello from A' })); });
const offer = await a.createOffer(); await a.setLocalDescription(offer);
await new Promise((r) => setTimeout(r, 500)); // gather host candidates
await b.setRemoteDescription(a.localDescription!);
const answer = await b.createAnswer(); await b.setLocalDescription(answer);
await new Promise((r) => setTimeout(r, 500));
await a.setRemoteDescription(b.localDescription!);
const msg = await Promise.race([got, new Promise<string>((_, j) => setTimeout(() => j(new Error('timeout 15s')), 15000))]);
console.log('RECEIVED', msg, `in ${Date.now() - t0}ms`, `offer-sdp=${a.localDescription!.sdp.length}B`);
await a.close(); await b.close(); process.exit(0);
