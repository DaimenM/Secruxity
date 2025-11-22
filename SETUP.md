# Setup Instructions

## Overview

This project enables real-time video/audio streaming between two devices using WebRTC:
- **Device A (Input)**: Captures camera/microphone and streams to Device B
- **Device B (Output)**: Receives and displays the stream from Device A
- **Signaling Server**: Must run on one device (or a third device) accessible to both

## Prerequisites

1. **Node.js** (v18+ recommended) and npm installed
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Install cloudflared** (for HTTPS/WSS setup - recommended):
   
   **macOS:**
   ```bash
   brew install cloudflare/cloudflare/cloudflared
   ```
   
   **Windows:**
   1. Download from [GitHub releases](https://github.com/cloudflare/cloudflared/releases)
   2. Extract the `cloudflared.exe` file (or `cloudflared-windows-amd64.exe` depending on your architecture)
   3. **Add to PATH** (recommended):
      - Move `cloudflared.exe` to a permanent location (e.g., `C:\Program Files\cloudflared\`)
      - Add that folder to your system PATH:
        - Open "Environment Variables" in Windows Settings
        - Edit "Path" under System variables
        - Add the folder containing `cloudflared.exe`
      - Restart your terminal/PowerShell
      - You may need to restart your computer
   4. **Or use directly** (if not in PATH):
      - Use the full path to cloudflared in commands
      - Example: `C:\Users\YourName\Downloads\cloudflared.exe tunnel --url http://localhost:3000`
   
   **Linux:**
   - Download from [GitHub releases](https://github.com/cloudflare/cloudflared/releases)
   - Or install via package manager if available
   
   **Verify installation:**
   ```bash
   cloudflared --version
   ```
   
   ⚠️ **Note for Windows users**: The `npm run tunnel:setup` script requires cloudflared to be in your PATH. If you haven't added it to PATH, you'll need to either:
   - Add it to PATH (recommended), or
   - Use the manual tunnel commands with the full path to cloudflared.exe

## Quick Start: Cloudflare Tunnel Setup (Recommended)

**Cloudflare Tunnel automatically handles HTTP to HTTPS conversion**, providing secure access to your app from anywhere without configuring routers or firewalls. This is the recommended setup, especially for camera/microphone access which requires HTTPS.

### Why Cloudflare Tunnel?

- ✅ **Automatic HTTPS/WSS**: No need to manage SSL certificates
- ✅ **Works from anywhere**: Access your app from any device, anywhere
- ✅ **No router configuration**: No need to open ports or configure port forwarding
- ✅ **Secure by default**: All traffic is encrypted through Cloudflare's network
- ✅ **Free**: Cloudflare Tunnel is free to use

### Step-by-Step Commands

#### Step 1: Start Next.js Development Server
Open **Terminal 1** and run:
```bash
npm run dev
```
Keep this terminal open. You should see Next.js starting on port 3000.

#### Step 2: Start WebSocket Signaling Server
Open **Terminal 2** and run:
```bash
npm run server
```
Keep this terminal open. You should see the WebSocket server on port 8080.

#### Step 3: Start Cloudflare Tunnel for Next.js (HTTPS)
Open **Terminal 3** and run:
```bash
npm run tunnel:quick
```

**Windows users**: If cloudflared is not in your PATH, use the full path instead:
```powershell
C:\Users\YourName\Downloads\cloudflared.exe tunnel --url http://localhost:3000
```

**IMPORTANT**: Copy the HTTPS URL that appears (looks like `https://abc-123.trycloudflare.com`)

#### Step 4: Start Cloudflare Tunnel for WebSocket (WSS)
Open **Terminal 4** and run:
```bash
npm run tunnel:ws
```

**Windows users**: If cloudflared is not in your PATH, use the full path instead:
```powershell
C:\Users\YourName\Downloads\cloudflared.exe tunnel --url http://localhost:8080
```

**IMPORTANT**: Copy the HTTPS URL that appears (looks like `https://xyz-456.trycloudflare.com`)

#### Step 5: Update Environment Variable
In the project root, create/update `.env.local`:
```bash
echo "NEXT_PUBLIC_WS_URL=wss://YOUR_WS_TUNNEL_URL" > .env.local
```
Replace `YOUR_WS_TUNNEL_URL` with the URL from Terminal 4, but change `https://` to `wss://`

**Example:**
```bash
echo "NEXT_PUBLIC_WS_URL=wss://xyz-456.trycloudflare.com" > .env.local
```

⚠️ **Important**: When using quick tunnels, you get TWO different URLs:
- One for Next.js (e.g., `https://abc-123.trycloudflare.com`)
- One for WebSocket (e.g., `https://xyz-456.trycloudflare.com`)

The app will try to auto-detect the WebSocket URL, but **if the URLs are different, you MUST set it manually**.

**When you need to set it:**
- ✅ Using quick tunnels with separate URLs (most common)
- ✅ Using named tunnels with different hostnames (e.g., `app.domain.com` and `ws.domain.com`)

**When you DON'T need to set it:**
- ✅ Local development (uses `ws://localhost:8080` automatically)
- ✅ Named tunnel with same hostname (auto-detected)

#### Step 6: Restart Next.js (to pick up new env variable)
Go back to **Terminal 1**, press `Ctrl+C` to stop it, then run again:
```bash
npm run dev
```

### Using the App

#### Device A (Input Device)
Open this URL in your browser (use the URL from Terminal 3):
```
https://YOUR_NEXTJS_TUNNEL_URL/input
```
Click "Turn on Camera" to start streaming.

#### Device B (Output Device)
Open this URL in your browser (use the URL from Terminal 3):
```
https://YOUR_NEXTJS_TUNNEL_URL/output
```
The stream should appear automatically when Device A starts streaming.

### Quick Reference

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

### Stopping Everything

To stop all services, run in any terminal:
```bash
pkill -f "next dev" && pkill -f "node server" && pkill -f "cloudflared tunnel"
```

Or manually stop each terminal with `Ctrl+C`.

### Alternative: Use the Setup Script

For an automated experience, you can also use:
```bash
npm run tunnel:setup
```

This interactive script will:
- Check if cloudflared is installed
- Guide you through login if needed
- Help you choose between quick test or production setup
- Provide step-by-step instructions

## Local Network Setup (Alternative)

If you prefer to run on your local network without HTTPS (note: camera/microphone may not work in some browsers without HTTPS):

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

### Finding Your IP Address

If you need to find your device's IP address:

- **Windows**: Run `ipconfig` in Command Prompt, look for "IPv4 Address"
- **Mac/Linux**: Run `ifconfig` or `ip addr`, look for your network interface's inet address

## Production Setup (Named Tunnel - Requires Cloudflare Account)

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
   
   The configuration file structure:
   ```yaml
   tunnel: YOUR_TUNNEL_ID
   credentials-file: /path/to/credentials.json
   
   ingress:
     - hostname: app.yourdomain.com
       service: http://localhost:3000
     - hostname: ws.yourdomain.com
       service: http://localhost:8080
     - service: http_status:404
   ```
   
   Update:
   - `tunnel: YOUR_TUNNEL_ID` - Replace with your actual tunnel ID
   - `credentials-file` - Path to the credentials file (usually in `.cloudflared/`)
   - `hostname` entries - Your custom domains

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

## Cloudflare Tunnel Quick Reference

### Quick Commands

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

**Windows users**: If cloudflared is not in your PATH, use the full path:
```powershell
# Example: Using cloudflared from Downloads folder
C:\Users\YourName\Downloads\cloudflared.exe tunnel --url http://localhost:3000
```

### Environment Variables Reference

Create `.env.local` with the appropriate values:

**For quick tunnels (ephemeral):**
```bash
NEXT_PUBLIC_WS_URL=wss://xyz-456.trycloudflare.com
```

**For named tunnels (production):**
```bash
NEXT_PUBLIC_WS_URL=wss://ws.yourdomain.com
APP_URL=https://app.yourdomain.com
```

### Condensed Workflow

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

## Important Notes

- **HTTPS/WSS Required**: Modern browsers require HTTPS for camera/microphone access. Cloudflare Tunnel provides this automatically.
- **Ephemeral vs Named**: Quick tunnels (`--url`) generate new URLs each time. Named tunnels provide stable URLs.
- **WebSocket Protocol**: Always use `wss://` (not `ws://`) when using Cloudflare Tunnel, as it handles TLS termination.
- **Multiple Tunnels**: You need separate tunnels for the Next.js app and WebSocket server when using quick tunnels. Named tunnels can route both through a single tunnel using different hostnames.

## Troubleshooting

### General Issues

- **Tunnels not connecting?** Make sure `npm run dev` and `npm run server` are running first
- **WebSocket connection fails?** Verify `.env.local` has `wss://` (not `ws://`) and the URL matches Terminal 4
- **Camera not working?** Make sure you're accessing via the HTTPS URL from Terminal 3, not `localhost`
- **Tunnel URL changes?** Quick tunnels generate new URLs each time. Use a named tunnel for stability
- **Need to restart?** Kill all processes and start from Step 1 again

### Local Network Issues

- Make sure both devices are on the same local network
- Ensure the signaling server is accessible (check firewall settings)
- Verify the IP address in `.env.local` matches the server's IP
- Check that port 8080 is not blocked by firewall

### Cloudflare Tunnel Issues

- **Tunnel not connecting**: Make sure both `npm run dev` and `npm run server` are running
- **WebSocket connection fails**: Verify you're using `wss://` (not `ws://`) in `NEXT_PUBLIC_WS_URL`
- **Camera not working**: Ensure you're accessing the app via HTTPS (not HTTP)

### Windows-Specific Issues

- **`npm run tunnel:setup` doesn't work**: Cloudflared must be in your PATH. Either:
  - Add cloudflared to your system PATH (see Prerequisites section), or
  - Use cloudflared commands directly with the full path:
    ```powershell
    # From your Downloads folder or wherever cloudflared.exe is located
    .\cloudflared.exe tunnel --url http://localhost:3000
    ```
- **`cloudflared` command not found**: 
  - Verify cloudflared is in PATH: `cloudflared --version`
  - If not, restart your terminal/PowerShell after adding to PATH
  - Or use the full path to `cloudflared.exe` in all commands
- **Script errors on Windows**: The `tunnel:setup` script is a bash script. On Windows, you can:
  - Use Git Bash or WSL to run it, or
  - Run the tunnel commands manually (see Quick Commands section)
