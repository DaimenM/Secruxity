#!/bin/bash

# Start Next.js tunnel
echo "Starting Next.js tunnel (HTTPS)..."
cloudflared tunnel --url http://localhost:3000 > /tmp/nextjs-tunnel.log 2>&1 &
NEXTJS_PID=$!
echo "Next.js tunnel PID: $NEXTJS_PID"

# Wait a bit for the URL to appear
sleep 5

# Start WebSocket tunnel
echo "Starting WebSocket tunnel (WSS)..."
cloudflared tunnel --url http://localhost:8080 > /tmp/ws-tunnel.log 2>&1 &
WS_PID=$!
echo "WebSocket tunnel PID: $WS_PID"

# Wait for URLs to appear
sleep 5

echo ""
echo "=== TUNNEL URLs ==="
echo ""
echo "Next.js App (HTTPS):"
grep -o 'https://[^ ]*\.trycloudflare\.com' /tmp/nextjs-tunnel.log | head -1 || echo "Checking..."
echo ""
echo "WebSocket Server (WSS):"
grep -o 'https://[^ ]*\.trycloudflare\.com' /tmp/ws-tunnel.log | head -1 || echo "Checking..."
echo ""
echo "Tunnels are running. Check the logs above for URLs."
echo "To stop: kill $NEXTJS_PID $WS_PID"
echo ""
echo "Full logs:"
echo "  Next.js: tail -f /tmp/nextjs-tunnel.log"
echo "  WebSocket: tail -f /tmp/ws-tunnel.log"

