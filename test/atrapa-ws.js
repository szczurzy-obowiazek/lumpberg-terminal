// Minimalny serwer WebSocket i koder wiadomości Yahoo do testów (bez zależności).
const crypto = require('node:crypto');
function varint(n) { const out = []; let v = BigInt(n); do { let b = Number(v & 127n); v >>= 7n; if (v) b |= 128; out.push(b); } while (v); return Buffer.from(out); }
function pricing({ symbol, price, time, hours = 1 }) {
  const f = Buffer.alloc(4); f.writeFloatLE(price);
  const id = Buffer.from(symbol);
  return Buffer.concat([Buffer.from([0x0a]), varint(id.length), id, Buffer.from([0x15]), f, Buffer.from([0x18]), varint(BigInt(time) * 2000n),
    Buffer.from([0x22, 3]), Buffer.from('USD'), ...(hours ? [Buffer.from([0x38]), varint(hours)] : [])]).toString('base64');
}
function attach(server) {
  const state = { sockets: new Set(), subscribed: new Set(), opened: 0 };
  server.on('upgrade', (req, sock) => {
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    state.sockets.add(sock); state.subscribed.clear(); state.opened++;
    let buf = Buffer.alloc(0);
    sock.on('error', () => {});
    sock.on('close', () => state.sockets.delete(sock));
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 6) {
        let len = buf[1] & 127, at = 2;
        if (len === 126) { len = buf.readUInt16BE(2); at = 4; }
        if (buf.length < at + 4 + len) return;
        const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + len)).map((b, i) => b ^ mask[i % 4]);
        const op = buf[0] & 15;
        buf = buf.subarray(at + 4 + len);
        if (op === 8) { sock.end(Buffer.from([0x88, 0])); continue; }
        if (op !== 1) continue;
        const m = JSON.parse(body.toString());
        (m.subscribe || []).forEach((s) => state.subscribed.add(s));
        (m.unsubscribe || []).forEach((s) => state.subscribed.delete(s));
      }
    });
  });
  state.tick = (t) => {
    const body = Buffer.from(JSON.stringify({ type: 'pricing', message: pricing({ time: Math.floor(Date.now() / 1000), ...t }) }));
    const head = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
    state.sockets.forEach((s) => s.write(Buffer.concat([head, body])));
  };
  state.drop = () => state.sockets.forEach((s) => s.destroy());
  return state;
}
module.exports = { attach, pricing };
