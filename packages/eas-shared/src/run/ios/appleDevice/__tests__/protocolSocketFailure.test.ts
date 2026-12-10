import net, { AddressInfo, Socket } from 'net';

import { AFCProtocolClient, AFC_OPS } from '../protocol/AFCProtocol';
import { LockdownProtocolClient, LockdownProtocolWriter } from '../protocol/LockdownProtocol';

/** A connected client socket, and the server's end of it, on localhost. */
async function socketPairAsync(): Promise<{ client: Socket; peer: Socket; close: () => void }> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const peerPromise = new Promise<Socket>((resolve) => server.once('connection', resolve));
  const client = net.connect(port, '127.0.0.1');
  await new Promise<void>((resolve) => client.once('connect', resolve));
  const peer = await peerPromise;
  return {
    client,
    peer,
    close: () => {
      client.destroy();
      peer.destroy();
      server.close();
    },
  };
}

function listenerCounts(socket: Socket) {
  return ['data', 'error', 'end', 'close'].map((event) => socket.listenerCount(event));
}

describe('ProtocolClient.sendMessage', () => {
  let pair: Awaited<ReturnType<typeof socketPairAsync>>;
  beforeEach(async () => {
    pair = await socketPairAsync();
  });
  afterEach(() => pair.close());

  it('resolves with the response and stops listening to the socket', async () => {
    const before = listenerCounts(pair.client);
    const lockdown = new LockdownProtocolClient(pair.client);
    pair.peer.once('data', () => {
      new LockdownProtocolWriter().write(pair.peer, { Request: 'QueryType', Type: 'lockdown' });
    });
    await expect(lockdown.sendMessage({ Request: 'QueryType' })).resolves.toEqual({
      Request: 'QueryType',
      Type: 'lockdown',
    });
    expect(listenerCounts(pair.client)).toEqual(before);
  });

  it('rejects when the peer closes the connection before responding', async () => {
    const lockdown = new LockdownProtocolClient(pair.client);
    pair.peer.once('data', () => pair.peer.end());
    await expect(lockdown.sendMessage({ Request: 'StartService' })).rejects.toMatchObject({
      code: 'APPLE_DEVICE_PROTOCOL',
      message: 'The device closed the connection before responding.',
    });
  });

  it('rejects instead of throwing on a socket error', async () => {
    const lockdown = new LockdownProtocolClient(pair.client);
    const request = lockdown.sendMessage({ Request: 'StartService' });
    const cause = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    pair.client.destroy(cause);
    await expect(request).rejects.toMatchObject({
      code: 'APPLE_DEVICE_PROTOCOL',
      error: cause,
    });
  });

  it('rejects at once when the socket is already destroyed', async () => {
    const lockdown = new LockdownProtocolClient(pair.client);
    pair.client.destroy();
    await expect(lockdown.sendMessage({ Request: 'QueryType' })).rejects.toMatchObject({
      code: 'APPLE_DEVICE_PROTOCOL',
    });
  });
});

describe('AFCProtocolClient.sendMessage', () => {
  let pair: Awaited<ReturnType<typeof socketPairAsync>>;
  beforeEach(async () => {
    pair = await socketPairAsync();
  });
  afterEach(() => pair.close());

  it('rejects pending and later requests once the peer closes the connection', async () => {
    const afc = new AFCProtocolClient(pair.client);
    pair.peer.once('data', () => pair.peer.end());
    await expect(
      afc.sendMessage({ operation: AFC_OPS.GET_FILE_INFO, data: Buffer.from('PublicStaging\0') })
    ).rejects.toMatchObject({ code: 'APPLE_DEVICE_PROTOCOL' });
    await expect(
      afc.sendMessage({ operation: AFC_OPS.GET_FILE_INFO, data: Buffer.from('PublicStaging\0') })
    ).rejects.toMatchObject({ code: 'APPLE_DEVICE_PROTOCOL' });
  });
});
