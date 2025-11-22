const { WebSocketServer } = require('ws');
const os = require('os');

const PORT = 8080;
const wss = new WebSocketServer({ host: '0.0.0.0', port: PORT });

// Get local IP address
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

const localIP = getLocalIP();

const clients = {
  inputs: [], // Array to support multiple inputs
  output: null,
};

wss.on('connection', (ws) => {
  console.log('Client connected');

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      if (data.type === 'register') {
        if (data.role === 'input') {
          // Add input client with unique ID
          const inputId = data.inputId || `input-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
          clients.inputs.push({ id: inputId, ws: ws });
          console.log(`Input device registered: ${inputId} (Total: ${clients.inputs.length})`);
          
          // Send confirmation with ID
          ws.send(JSON.stringify({ type: 'registered', inputId: inputId }));
          
          // Notify output about new input
          if (clients.output && clients.output.readyState === WebSocket.OPEN) {
            clients.output.send(JSON.stringify({ 
              type: 'input-list-update', 
              inputs: clients.inputs.map(inp => ({ id: inp.id }))
            }));
          }
        } else if (data.role === 'output') {
          clients.output = ws;
          console.log('Output device registered');
          
          // Send current input list to output
          ws.send(JSON.stringify({ 
            type: 'input-list-update', 
            inputs: clients.inputs.map(inp => ({ id: inp.id }))
          }));
        }
      } else if (data.type === 'offer') {
        // Forward offer from input to output (include inputId)
        if (clients.output && clients.output.readyState === WebSocket.OPEN) {
          clients.output.send(JSON.stringify(data));
        }
      } else if (data.type === 'answer') {
        // Forward answer from output to specific input
        const inputClient = clients.inputs.find(inp => inp.id === data.inputId);
        if (inputClient && inputClient.ws.readyState === WebSocket.OPEN) {
          inputClient.ws.send(JSON.stringify(data));
        }
      } else if (data.type === 'ice-candidate') {
        // Forward ICE candidate
        if (data.role === 'input' && clients.output && clients.output.readyState === WebSocket.OPEN) {
          clients.output.send(JSON.stringify(data));
        } else if (data.role === 'output') {
          // Forward to specific input
          const inputClient = clients.inputs.find(inp => inp.id === data.inputId);
          if (inputClient && inputClient.ws.readyState === WebSocket.OPEN) {
            inputClient.ws.send(JSON.stringify(data));
          }
        }
      } else if (data.type === 'request-offer') {
        // Output requests an offer from a specific input
        const inputClient = clients.inputs.find(inp => inp.id === data.inputId);
        if (inputClient && inputClient.ws.readyState === WebSocket.OPEN) {
          inputClient.ws.send(JSON.stringify({ type: 'initiate-offer', inputId: data.inputId }));
        }
      }
    } catch (error) {
      console.error('Error handling message:', error);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
    // Remove input from array
    const inputIndex = clients.inputs.findIndex(inp => inp.ws === ws);
    if (inputIndex !== -1) {
      const removedInput = clients.inputs[inputIndex];
      clients.inputs.splice(inputIndex, 1);
      console.log(`Input device removed: ${removedInput.id} (Remaining: ${clients.inputs.length})`);
      
      // Notify output about removed input
      if (clients.output && clients.output.readyState === WebSocket.OPEN) {
        clients.output.send(JSON.stringify({ 
          type: 'input-list-update', 
          inputs: clients.inputs.map(inp => ({ id: inp.id }))
        }));
      }
    }
    if (clients.output === ws) {
      clients.output = null;
    }
  });
});

console.log('WebSocket signaling server running:');
console.log(`  Local:   ws://localhost:${PORT}`);
console.log(`  Network: ws://${localIP}:${PORT}`);
console.log('\nUse the Network address on both devices.');

