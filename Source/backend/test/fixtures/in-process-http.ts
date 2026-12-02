import type { INestApplication } from '@nestjs/common';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';

// Exercise real Express/Nest middleware without opening a network port.
// The only substituted edge is the transport, useful in hosts that deny loopback sockets.
export async function inProcessHttp(app: INestApplication, method: string, url: string, body?: unknown,
  headers: Record<string, string> = {}): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
  const data = body === undefined ? undefined : { text: JSON.stringify(body), contentType: 'application/json' };
  const response = await inProcessTextHttp(app, method, url, data, headers);
  return { ...response, body: response.body ? JSON.parse(response.body) as unknown : null };
}

export function inProcessTextHttp(app: INestApplication, method: string, url: string,
  body?: { text: string; contentType: string }, headers: Record<string, string> = {},
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = new Duplex({ read() {}, write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
    Object.defineProperty(socket, 'remoteAddress', { value: '127.0.0.1' });
    const req = new IncomingMessage(socket as Socket);
    req.method = method;
    req.url = url;
    req.httpVersion = '1.1';
    req.httpVersionMajor = 1;
    req.httpVersionMinor = 1;
    const bytes = body === undefined ? null : Buffer.from(body.text);
    req.headers = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
    if (body && bytes) {
      req.headers['content-type'] = body.contentType;
      req.headers['content-length'] = String(bytes.length);
    }
    const res = new ServerResponse(req);
    res.assignSocket(socket as Socket);
    const timer = setTimeout(() => reject(new Error('In-process HTTP response timed out')), 3000);
    socket.on('error', error => { clearTimeout(timer); reject(error); });
    res.on('finish', () => {
      clearTimeout(timer);
      const raw = Buffer.concat(chunks).toString('utf8');
      const payload = raw.slice(raw.indexOf('\r\n\r\n') + 4);
      resolve({
        status: res.statusCode,
        headers: Object.fromEntries(Object.entries(res.getHeaders()).map(([key, value]) => [key, String(value)])),
        body: payload,
      });
    });
    app.getHttpServer().emit('request', req, res);
    if (bytes) req.push(bytes);
    // The real HTTP parser marks the complete message before ending the input stream.
    // Without this, IncomingMessage destroys the transport as an aborted request.
    req.complete = true;
    req.push(null);
  });
}
