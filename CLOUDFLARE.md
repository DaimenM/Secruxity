# Cloudflare Tunnel Quick Reference

## Quick Commands

```bash
# Install cloudflared (macOS)
brew install cloudflare/cloudflare/cloudflared

# Quick test - expose Next.js app
npm run tunnel:quick

# Quick test - expose WebSocket server
npm run tunnel:ws

# Interactive setup
npm run tunnel:setup

# Run named tunnel (production)
npm run tunnel:run
```

## Environment Variables

Create `.env.local`:

```bash
# For quick tunnels (ephemeral)
NEXT_PUBLIC_WS_URL=wss://xyz-456.trycloudflare.com

# For named tunnels (production)
NEXT_PUBLIC_WS_URL=wss://ws.yourdomain.com
APP_URL=https://app.yourdomain.com
```

## Workflow

1. **Start local services:**
   ```bash
   npm run dev      # Terminal 1
   npm run server   # Terminal 2
   ```

2. **Start tunnels:**
   ```bash
   npm run tunnel:quick   # Terminal 3 (Next.js)
   npm run tunnel:ws      # Terminal 4 (WebSocket)
   ```

3. **Copy URLs and update `.env.local`**

4. **Access via HTTPS URL** - camera/mic will work!

## Configuration File

The tunnel configuration is in `.cloudflared/config.yml`. For named tunnels, update:
- `tunnel: YOUR_TUNNEL_ID`
- `credentials-file: /path/to/credentials.json`
- `hostname` entries for your domains

## Benefits

- ✅ Automatic HTTPS/WSS conversion
- ✅ No router configuration needed
- ✅ Works from anywhere
- ✅ Free to use
- ✅ Secure by default

