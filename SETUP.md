# Setup Instructions

## Overview
- **Device A (Input)**: Captures camera/microphone and streams to Device B
- **Device B (Output)**: Receives and displays the stream from Device A
- **Signaling Server**: Must run on one device (or a third device) accessible to both

## Step-by-Step Setup

### Option 1: Run Signaling Server on Device A

#### On Device A:
1. **Start the signaling server:**
   ```bash
   npm run server
   ```
   Note the IP address shown (e.g., `ws://192.168.1.100:8080`)

2. **Set the WebSocket URL:**
   Create a `.env.local` file in the project root:
   ```
   NEXT_PUBLIC_WS_URL=ws://YOUR_DEVICE_A_IP:8080
   ```
   Replace `YOUR_DEVICE_A_IP` with the IP shown by the server (e.g., `ws://192.168.1.100:8080`)

3. **Start the Next.js app:**
   ```bash
   npm run dev
   ```

4. **Open the input page:**
   - Go to `http://localhost:3000/input` (or `http://YOUR_DEVICE_A_IP:3000/input`)
   - Click "Turn on Camera"

#### On Device B:
1. **Set the WebSocket URL:**
   Create a `.env.local` file in the project root:
   ```
   NEXT_PUBLIC_WS_URL=ws://YOUR_DEVICE_A_IP:8080
   ```
   Replace `YOUR_DEVICE_A_IP` with Device A's IP address

2. **Start the Next.js app:**
   ```bash
   npm run dev
   ```

3. **Open the output page:**
      - Go to `http://localhost:3000/output` (or `http://YOUR_DEVICE_B_IP:3000/output`)
      - The stream should appear automatically when Device A starts streaming

### Option 2: Run Signaling Server on a Third Device

If you have a third device (or want to run the server separately):

1. **On the server device:**
   ```bash
   npm run server
   ```
   Note the IP address shown

2. **On both Device A and Device B:**
   - Create `.env.local` with the server's IP address
   - Run `npm run dev`
   - Follow the steps above for each device

## Finding Your IP Address

If you need to find your device's IP address:

- **Windows**: Run `ipconfig` in Command Prompt, look for "IPv4 Address"
- **Mac/Linux**: Run `ifconfig` or `ip addr`, look for your network interface's inet address

## Troubleshooting

- Make sure both devices are on the same local network
- Ensure the signaling server is accessible (check firewall settings)
- Verify the IP address in `.env.local` matches the server's IP
- Check that port 8080 is not blocked by firewall

## 🌐 Cloudflare Tunnel Setup (Recommended - HTTPS/WSS)

**Cloudflare Tunnel automatically handles HTTP to HTTPS conversion**, providing secure access to your app from anywhere without configuring routers or firewalls. This is the recommended setup for production use.

### Why Cloudflare Tunnel?

- ✅ **Automatic HTTPS/WSS**: No need to manage SSL certificates
- ✅ **Works from anywhere**: Access your app from any device, anywhere
- ✅ **No router configuration**: No need to open ports or configure port forwarding
- ✅ **Secure by default**: All traffic is encrypted through Cloudflare's network
- ✅ **Free**: Cloudflare Tunnel is free to use

### Quick Start (Ephemeral Tunnels - No Account Required)

Perfect for testing and development:

1. **Install cloudflared:**
   ```bash
   # macOS
   brew install cloudflare/cloudflare/cloudflared
   
   # Linux (download from GitHub)
   # https://github.com/cloudflare/cloudflared/releases
   
   # Or use the setup script
   npm run tunnel:setup
   ```

2. **Start your local services:**
   ```bash
   # Terminal 1: Start Next.js app
   npm run dev
   
   # Terminal 2: Start WebSocket signaling server
   npm run server
   ```

3. **Start Cloudflare tunnels:**
   ```bash
   # Terminal 3: Expose Next.js app (HTTPS)
   npm run tunnel:quick
   # Copy the HTTPS URL shown (e.g., https://abc-123.trycloudflare.com)
   
   # Terminal 4: Expose WebSocket server (WSS)
   npm run tunnel:ws
   # Copy the HTTPS URL shown (e.g., https://xyz-456.trycloudflare.com)
   ```

4. **Update environment variables (if using separate tunnels):**
   
   ⚠️ **Important**: When using quick tunnels, you get TWO different URLs:
   - One for Next.js (e.g., `https://abc-123.trycloudflare.com`)
   - One for WebSocket (e.g., `https://xyz-456.trycloudflare.com`)
   
   The app will try to auto-detect the WebSocket URL, but **if the URLs are different, you MUST set it manually**.
   
   Create a `.env.local` file in the project root:
   ```bash
   # Use the WebSocket tunnel URL, replacing https:// with wss://
   NEXT_PUBLIC_WS_URL=wss://xyz-456.trycloudflare.com
   
   # Optional: App URL for shareable links
   APP_URL=https://abc-123.trycloudflare.com
   ```
   
   **When you need to set it:**
   - ✅ Using quick tunnels with separate URLs (most common)
   - ✅ Using named tunnels with different hostnames (e.g., `app.domain.com` and `ws.domain.com`)
   
   **When you DON'T need to set it:**
   - ✅ Local development (uses `ws://localhost:8080` automatically)
   - ✅ Named tunnel with same hostname (auto-detected)

5. **Access your app:**
   - Open the Next.js HTTPS URL in any browser
   - Navigate to `/input` or `/output` pages
   - The app will automatically use WSS for WebSocket connections

### Production Setup (Named Tunnel - Requires Cloudflare Account)

For a stable, production-ready setup with custom domains:

1. **Install and login to Cloudflare:**
   ```bash
   brew install cloudflare/cloudflare/cloudflared
   cloudflared tunnel login
   ```

2. **Create a named tunnel:**
   ```bash
   cloudflared tunnel create secruxity
   ```

3. **Configure the tunnel:**
   
   The configuration file is already created at `.cloudflared/config.yml`. Update it with your tunnel ID:
   ```bash
   # Get your tunnel ID
   cloudflared tunnel list
   
   # Edit .cloudflared/config.yml and replace YOUR_TUNNEL_ID
   ```

4. **Set up DNS records:**
   
   In your Cloudflare dashboard:
   - Create CNAME: `app.yourdomain.com` → `YOUR_TUNNEL_ID.cfargotunnel.com`
   - Create CNAME: `ws.yourdomain.com` → `YOUR_TUNNEL_ID.cfargotunnel.com`

5. **Update environment variables:**
   ```bash
   NEXT_PUBLIC_WS_URL=wss://ws.yourdomain.com
   APP_URL=https://app.yourdomain.com
   ```

6. **Run the tunnel:**
   ```bash
   npm run tunnel:run
   # Or: cloudflared tunnel run secruxity
   ```

### Using the Setup Script

For an interactive setup experience:

```bash
npm run tunnel:setup
```

This script will:
- Check if cloudflared is installed
- Guide you through login if needed
- Help you choose between quick test or production setup
- Provide step-by-step instructions

### Important Notes

- **HTTPS/WSS Required**: Modern browsers require HTTPS for camera/microphone access. Cloudflare Tunnel provides this automatically.
- **Ephemeral vs Named**: Quick tunnels (`--url`) generate new URLs each time. Named tunnels provide stable URLs.
- **WebSocket Protocol**: Always use `wss://` (not `ws://`) when using Cloudflare Tunnel, as it handles TLS termination.
- **Multiple Tunnels**: You need separate tunnels for the Next.js app and WebSocket server when using quick tunnels. Named tunnels can route both through a single tunnel using different hostnames.

### Troubleshooting

- **Tunnel not connecting**: Make sure both `npm run dev` and `npm run server` are running
- **WebSocket connection fails**: Verify you're using `wss://` (not `ws://`) in `NEXT_PUBLIC_WS_URL`
- **Camera not working**: Ensure you're accessing the app via HTTPS (not HTTP)
- **Tunnel URL changes**: Quick tunnels generate new URLs each time. Use a named tunnel for stability

