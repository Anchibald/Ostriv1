import { test } from 'tap';
import { buildApp } from '../src/app.js';
import { io as Client } from 'socket.io-client';

test('real-time sync: messages and dice rolls', async (t) => {
  const fastify = buildApp();
  await fastify.ready();
  await fastify.listen({ port: 0 });
  const address = fastify.server.address() as any;
  const url = `http://localhost:${address.port}`;

  const gmClient = Client(url, { transports: ['websocket'] });
  
  const sessionId = await new Promise<string>((resolve) => {
    gmClient.emit('create-session', (res: any) => resolve(res.sessionId));
  });

  const playerClient = Client(url, { transports: ['websocket'] });
  await new Promise((resolve) => {
    playerClient.emit('join-session', { sessionId }, () => resolve(null));
  });

  // Тест повідомлення: гравець надсилає, GM отримує
  const messagePromise = new Promise<any>((resolve) => {
    gmClient.on('new-log', function listener(data) {
      if (data.type === 'chat') {
        gmClient.off('new-log', listener);
        resolve(data);
      }
    });
  });

  playerClient.emit('send-message', { sessionId, message: 'Привіт, я вижив!' });

  const receivedMsg = await messagePromise;
  t.equal(receivedMsg.message, 'Привіт, я вижив!', 'GM should receive player message');
  t.equal(receivedMsg.type, 'chat', 'Message type should be chat');

  // Тест кидка кубика: гравець кидає d6 командою, GM бачить результат
  const rollPromise = new Promise<any>((resolve) => {
    gmClient.on('new-log', (data) => { if (data.type === 'roll') resolve(data); });
  });
  playerClient.emit('send-message', { sessionId, message: '/roll 1d6' });
  const receivedRoll = await rollPromise;
  t.equal(receivedRoll.dice, '1d6', 'GM should receive dice type');
  const n = Number(receivedRoll.result);
  t.ok(n >= 1 && n <= 6, 'd6 result is 1..6');

  gmClient.close();
  playerClient.close();
  await fastify.close();
});
