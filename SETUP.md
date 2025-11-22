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

