# Quick Start Guide - Cloudflare Tunnel Setup

This guide shows you exactly what commands to run to get everything working with Cloudflare tunnels.

## Prerequisites

1. **Install cloudflared** (if not already installed):
   ```bash
   brew install cloudflare/cloudflare/cloudflared
   ```

2. **Install dependencies** (if not done):
   ```bash
   npm install
   ```

## Step-by-Step Commands

### Step 1: Start Next.js Development Server
Open **Terminal 1** and run:
```bash
npm run dev
```
Keep this terminal open. You should see Next.js starting on port 3000.

### Step 2: Start WebSocket Signaling Server
Open **Terminal 2** and run:
```bash
npm run server
```
Keep this terminal open. You should see the WebSocket server on port 8080.

### Step 3: Start Cloudflare Tunnel for Next.js (HTTPS)
Open **Terminal 3** and run:
```bash
npm run tunnel:quick
```
**IMPORTANT**: Copy the HTTPS URL that appears (looks like `https://abc-123.trycloudflare.com`)

### Step 4: Start Cloudflare Tunnel for WebSocket (WSS)
Open **Terminal 4** and run:
```bash
npm run tunnel:ws
```
**IMPORTANT**: Copy the HTTPS URL that appears (looks like `https://xyz-456.trycloudflare.com`)

### Step 5: Update Environment Variable
In the project root, create/update `.env.local`:
```bash
echo "NEXT_PUBLIC_WS_URL=wss://YOUR_WS_TUNNEL_URL" > .env.local
```
Replace `YOUR_WS_TUNNEL_URL` with the URL from Terminal 4, but change `https://` to `wss://`

**Example:**
```bash
echo "NEXT_PUBLIC_WS_URL=wss://xyz-456.trycloudflare.com" > .env.local
```

### Step 6: Restart Next.js (to pick up new env variable)
Go back to **Terminal 1**, press `Ctrl+C` to stop it, then run again:
```bash
npm run dev
```

## Using the App

### Device A (Input Device)
Open this URL in your browser (use the URL from Terminal 3):
```
https://YOUR_NEXTJS_TUNNEL_URL/input
```

### Device B (Output Device)
Open this URL in your browser (use the URL from Terminal 3):
```
https://YOUR_NEXTJS_TUNNEL_URL/output
```

## Quick Reference

**All commands in order:**
```bash
# Terminal 1
npm run dev

# Terminal 2
npm run server

# Terminal 3
npm run tunnel:quick
# Copy the HTTPS URL shown

# Terminal 4
npm run tunnel:ws
# Copy the HTTPS URL shown, change https:// to wss://

# Update .env.local (replace with your actual WSS URL)
echo "NEXT_PUBLIC_WS_URL=wss://your-ws-tunnel-url.trycloudflare.com" > .env.local

# Back to Terminal 1 - restart Next.js
# Press Ctrl+C, then:
npm run dev
```

## Stopping Everything

To stop all services, run in any terminal:
```bash
pkill -f "next dev" && pkill -f "node server" && pkill -f "cloudflared tunnel"
```

Or manually stop each terminal with `Ctrl+C`.

## Troubleshooting

- **Tunnels not connecting?** Make sure `npm run dev` and `npm run server` are running first
- **WebSocket connection fails?** Verify `.env.local` has `wss://` (not `ws://`) and the URL matches Terminal 4
- **Camera not working?** Make sure you're accessing via the HTTPS URL from Terminal 3, not `localhost`
- **Need to restart?** Kill all processes and start from Step 1 again

## Alternative: Use the Setup Script

For an automated experience, you can also use:
```bash
npm run tunnel:setup
```

This interactive script will guide you through the process.

