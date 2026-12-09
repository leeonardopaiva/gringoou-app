import net from 'node:net';

/**
 * Servidor SMTP mínimo, só em 127.0.0.1, que guarda o que recebe e não entrega nada a ninguém. Os testes apontam o
 * EMAIL_SERVER_HOST para ele: o código de envio real roda por inteiro, mas nenhum e-mail sai da máquina.
 */
export type SinkMessage = { to: string[]; data: string };

export const startSmtpSink = async (fixedPort = 0) => {
  const messages: SinkMessage[] = [];
  const server = net.createServer((socket) => {
    let to: string[] = [];
    let inData = false;
    let data = '';
    let buffer = '';
    socket.write('220 sink ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          data = buffer.slice(0, end);
          buffer = buffer.slice(end + 5);
          inData = false;
          messages.push({ to, data });
          to = [];
          socket.write('250 queued\r\n');
          continue;
        }
        const lineEnd = buffer.indexOf('\r\n');
        if (lineEnd < 0) return;
        const line = buffer.slice(0, lineEnd);
        buffer = buffer.slice(lineEnd + 2);
        const command = line.toUpperCase();
        if (command.startsWith('EHLO') || command.startsWith('HELO')) socket.write('250-sink\r\n250 AUTH PLAIN\r\n');
        else if (command.startsWith('AUTH')) socket.write('235 ok\r\n');
        else if (command.startsWith('MAIL FROM')) socket.write('250 ok\r\n');
        else if (command.startsWith('RCPT TO')) {
          to.push(line.replace(/^RCPT TO:\s*<?/i, '').replace(/>.*$/, ''));
          socket.write('250 ok\r\n');
        } else if (command === 'DATA') {
          inData = true;
          socket.write('354 go\r\n');
        } else if (command === 'QUIT') {
          socket.write('221 bye\r\n');
          socket.end();
        } else socket.write('250 ok\r\n');
      }
    });
    socket.on('error', () => undefined);
  });
  await new Promise<void>((resolve) => server.listen(fixedPort, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  return {
    port,
    messages,
    clear: () => { messages.length = 0; },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};
