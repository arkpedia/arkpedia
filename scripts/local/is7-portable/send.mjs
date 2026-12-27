// Optional, user-started transfer of the single offline tester from the Mac.
// Only use on a trusted LAN. Compare the printed hash before opening the copy.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { defaultOutput } from './sources.mjs';

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--loopback')) throw Error('Usage: node send.mjs [--loopback]');
const loopback = args.includes('--loopback');
const file = 'IS7-Floors.html';
// The existing Mac launcher runs beside its last explicitly built file.
const bytes = readFileSync(existsSync(file) ? file : defaultOutput);
if (!bytes.subarray(0, 1024).includes('IS7 · Floor maps | Arkpedia offline v5')) throw Error('Unexpected HTML file');

const lan = /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./;
const address = loopback ? '127.0.0.1' : Object.entries(networkInterfaces())
  .filter(([name]) => /^en\d+$/.test(name))
  .flatMap(([, entries]) => entries)
  .find(entry => entry.family === 'IPv4' && !entry.internal && lan.test(entry.address))?.address;
if (!address) throw Error('Connect the Mac to your private Wi-Fi or Ethernet first.');

const path = '/' + randomBytes(16).toString('hex');
let sending = false;
const server = createServer({ headersTimeout: 5000, requestTimeout: 10000 }, (request, response) => {
  response.setHeader('Connection', 'close');
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET' || request.url !== path || sending ||
      (!loopback && !lan.test(request.socket.remoteAddress)) ||
      request.headers.host !== address + ':' + server.address().port ||
      request.headers['transfer-encoding'] || Number(request.headers['content-length'] || 0) !== 0) {
    response.writeHead(404).end();
    return;
  }
  sending = true;
  response.on('finish', () => {
    clearTimeout(timer);
    server.close();
    console.log('File sent. Transfer closed.');
  });
  response.on('close', () => { if (!response.writableFinished) sending = false; });
  response.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': 'attachment; filename="' + file + '"',
    'Content-Length': bytes.length,
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(bytes);
});
server.setTimeout(15000);
server.listen(0, address, () => {
  console.log('One download on your trusted LAN. Expires in 10 minutes. Press Ctrl+C to cancel.');
  console.log('http://' + address + ':' + server.address().port + path);
  console.log('SHA256', createHash('sha256').update(bytes).digest('hex'));
});
const timer = setTimeout(() => {
  server.close();
  server.closeAllConnections();
  console.log('Transfer expired.');
}, 10 * 60_000);
