# Quick Start Guide

## One-Command Startup

Simply run:

```bash
npm run start:all
```

This will automatically:
1. ✅ Start the Next.js dev server (port 3000)
2. ✅ Start the WebSocket signaling server (port 8080)
3. ✅ Set up Cloudflare tunnels for both services
4. ✅ Update `.env.local` with tunnel URLs automatically
5. ✅ Display all service URLs

## What You Need

- **Node.js** and **npm** installed
- **cloudflared** installed (for tunnels)
  - Download from: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/
  - Or install via package manager:
    - Windows: `winget install --id Cloudflare.cloudflared`
    - macOS: `brew install cloudflare/cloudflare/cloudflared`
    - Linux: Download from the link above

## Stopping Services

Press `Ctrl+C` in the terminal to stop all services at once.

## Manual Setup (if needed)

If you prefer to run services separately:

1. **Terminal 1** - Next.js:
   ```bash
   npm run dev
   ```

2. **Terminal 2** - WebSocket Server:
   ```bash
   npm run server
   ```

3. **Terminal 3** - Web Tunnel:
   ```bash
   npm run tunnel:quick
   ```

4. **Terminal 4** - WebSocket Tunnel:
   ```bash
   npm run tunnel:ws
   ```

Then manually update `.env.local` with the tunnel URLs.

## Environment Variables

The startup script automatically updates `.env.local` with:
- `NEXT_PUBLIC_WS_URL` - The WebSocket tunnel URL (wss://...)

Make sure you have:
- `GEMINI_API_KEY` - Your Gemini API key (add manually if not present)

