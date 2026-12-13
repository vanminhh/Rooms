// A single-connection PostgreSQL wire bridge to in-memory PGlite for Prisma
// integration tests. It listens only on loopback and never reads DATABASE_URL.
import net from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadCheckSchema } from '../../prisma/check-schema.mjs';

function frame(type, payload) {
  const result = Buffer.alloc(5 + payload.length);
  result[0] = type.charCodeAt(0);
  result.writeInt32BE(4 + payload.length, 1);
  payload.copy(result, 5);
  return result;
}
function int32(value) { const result = Buffer.alloc(4); result.writeInt32BE(value); return result; }

export async function openIsolatedPrisma() {
  const db = new PGlite();
  const root = resolve('.');
  await db.exec(loadCheckSchema(root, resolve(root, 'prisma')).sql);
  await db.exec(readFileSync(resolve(root, 'prisma/constraints.sql'), 'utf8'));
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => undefined);
    let buffer = Buffer.alloc(0);
    let starting = true;
    let sequence = Promise.resolve();
    socket.on('data', data => {
      buffer = Buffer.concat([buffer, data]);
      for (;;) {
        if (starting) {
          if (buffer.length < 4) break;
          const length = buffer.readInt32BE(0);
          if (buffer.length < length) break;
          const code = buffer.readInt32BE(4);
          buffer = buffer.subarray(length);
          if (code === 80877103 || code === 80877104) { socket.write('N'); continue; }
          socket.write(Buffer.concat([
            frame('R', int32(0)), frame('S', Buffer.from('server_version\0' + '15.0\0')),
            frame('S', Buffer.from('client_encoding\0UTF8\0')), frame('K', Buffer.alloc(8)), frame('Z', Buffer.from('I')),
          ]));
          starting = false;
          continue;
        }
        if (buffer.length < 5) break;
        const length = buffer.readInt32BE(1) + 1;
        if (buffer.length < length) break;
        const packet = buffer.subarray(0, length);
        buffer = buffer.subarray(length);
        if (packet[0] === 88) { socket.end(); continue; }
        sequence = sequence.then(async () => {
          const response = Buffer.from(await db.execProtocolRaw(packet));
          const pieces = [];
          for (let at = 0; at < response.length;) {
            const size = 1 + response.readInt32BE(at + 1);
            // PGlite adds ReadyForQuery after each packet. Extended-protocol
            // clients expect it only after Sync (or a simple Query).
            if (response[at] !== 90 || packet[0] === 81 || packet[0] === 83) pieces.push(response.subarray(at, at + size));
            at += size;
          }
          if (pieces.length) socket.write(Buffer.concat(pieces));
        }).catch(() => socket.destroy());
      }
    });
  });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const { port } = server.address();
  const prisma = new PrismaClient({ datasources: { db: {
    url: `postgresql://test:test@127.0.0.1:${port}/test?connection_limit=1&sslmode=disable`,
  } } });
  return {
    db, prisma,
    async close() {
      await prisma.$disconnect();
      for (const socket of sockets) socket.destroy();
      await new Promise(resolveClose => server.close(resolveClose));
      await db.close();
    },
  };
}
