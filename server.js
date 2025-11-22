const { WebSocketServer } = require('ws');

const wss = new WebSocketServer({ port: 8080 });

const clients = {
  input: null,
  output: null,
};

wss.on('connection', (ws) => {
  console.log('Client connected');

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      if (data.type === 'register') {
        if (data.role === 'input') {
          clients.input = ws;
          console.log('Input device registered');
        } else if (data.role === 'output') {
          clients.output = ws;
          console.log('Output device registered');
        }
      } else if (data.type === 'offer') {
        // Forward offer from input to output
        if (clients.output && clients.output.readyState === WebSocket.OPEN) {
          clients.output.send(JSON.stringify(data));
        }
      } else if (data.type === 'answer') {
        // Forward answer from output to input
        if (clients.input && clients.input.readyState === WebSocket.OPEN) {
          clients.input.send(JSON.stringify(data));
        }
      } else if (data.type === 'ice-candidate') {
        // Forward ICE candidate
        if (data.role === 'input' && clients.output && clients.output.readyState === WebSocket.OPEN) {
          clients.output.send(JSON.stringify(data));
        } else if (data.role === 'output' && clients.input && clients.input.readyState === WebSocket.OPEN) {
          clients.input.send(JSON.stringify(data));
        }
      }
    } catch (error) {
      console.error('Error handling message:', error);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
    if (clients.input === ws) {
      clients.input = null;
    }
    if (clients.output === ws) {
      clients.output = null;
    }
  });
});

console.log('WebSocket signaling server running on ws://localhost:8080');

