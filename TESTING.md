# Testing Guide - Cross-Device Setup

## Quick Start for Testing with Two Devices

### Step 1: Start the Signaling Server
On your main device (Device A), start the signaling server:
```bash
npm run server
```

You'll see output like:
```
WebSocket signaling server running:
  Local:   ws://localhost:8080
  Network: ws://192.168.1.100:8080
```

**Note the Network IP** (e.g., `192.168.1.100`)

### Step 2: Start Next.js Development Server
On the same device (Device A), start Next.js:
```bash
npm run dev
```

You'll see output like:
```
  ▲ Next.js 16.0.3
  - Local:        http://localhost:3000
  - Network:      http://192.168.1.100:3000
```

**Note the Network address** (e.g., `http://192.168.1.100:3000`)

### Step 3: Access the Input Page via Network IP

**IMPORTANT**: Don't use `localhost`! Use the network IP instead.

On Device A, open:
```
http://192.168.1.100:3000/input
```
(Replace `192.168.1.100` with your actual network IP)

### Step 4: Connect from Another Device

On Device B (another device on the same network), open:
```
http://192.168.1.100:3000/output?server=192.168.1.100:8080
```

Or simply use the **shareable link** shown on the Input page - just copy and paste it into Device B's browser!

## Why It Wasn't Working Before

1. **Next.js was only accessible via localhost**: 
   - Fixed by adding `-H 0.0.0.0` to the dev script
   - Now Next.js binds to all network interfaces

2. **WebSocket connection was hardcoded to localhost**:
   - Fixed by detecting network IP and using it for WebSocket connection
   - Now uses network IP when page is accessed via network IP

3. **Accessing via localhost**:
   - `localhost` only works on the same device
   - You must use the network IP (e.g., `192.168.1.100:3000`) to access from other devices

## Troubleshooting

### "Failed to connect to signaling server"
- Make sure `npm run server` is running
- Check that port 8080 is not blocked by firewall
- Verify you're using the network IP, not localhost

### "Connection works on same device but not on different device"
- Make sure both devices are on the same Wi-Fi network
- Access the page via network IP (e.g., `http://192.168.1.100:3000/input`), not `localhost`
- Check firewall settings on Device A (port 3000 and 8080 should be open)

### "Camera/microphone not accessible" or "getUserMedia failed"
- **Note**: Modern browsers require HTTPS (or localhost) to access camera/microphone from network IPs
- Camera will work on `localhost` but may not work from network IP with HTTP
- For camera access from network IP, you would need HTTPS (not currently set up)

### Finding Your Network IP
- **Mac/Linux**: Run `ifconfig` or `ip addr` and look for your Wi-Fi interface's `inet` address
- **Windows**: Run `ipconfig` and look for "IPv4 Address" under your network adapter
- The server.js output also shows your network IP when it starts

## Testing Checklist

- [ ] Signaling server is running (`npm run server`)
- [ ] Next.js dev server is running (`npm run dev`)
- [ ] Both show network IP addresses in their output
- [ ] Accessing `/input` via network IP (not localhost)
- [ ] Shareable link is displayed on the Input page
- [ ] Both devices are on the same Wi-Fi network
- [ ] Firewall allows connections on ports 3000 and 8080
