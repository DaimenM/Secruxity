#!/bin/bash

# Cloudflare Tunnel Setup Script
# This script helps set up Cloudflare tunneling for HTTPS/WSS access

set -e

echo "🔒 Cloudflare Tunnel Setup for Secruxity"
echo "=========================================="
echo ""

# Check if cloudflared is installed
if ! command -v cloudflared &> /dev/null; then
    echo "❌ cloudflared is not installed."
    echo ""
    echo "Install it with:"
    echo "  macOS:   brew install cloudflare/cloudflare/cloudflared"
    echo "  Linux:   Download from https://github.com/cloudflare/cloudflared/releases"
    echo "  Windows: Download from https://github.com/cloudflare/cloudflared/releases"
    exit 1
fi

echo "✅ cloudflared is installed"
echo ""

# Check if user is logged in
if ! cloudflared tunnel list &> /dev/null; then
    echo "⚠️  Not logged in to Cloudflare. Logging in..."
    cloudflared tunnel login
fi

echo "Choose setup method:"
echo "1) Quick test (ephemeral tunnels - no account needed)"
echo "2) Named tunnel (production - requires Cloudflare account)"
echo ""
read -p "Enter choice [1 or 2]: " choice

case $choice in
    1)
        echo ""
        echo "🚀 Starting ephemeral tunnels..."
        echo ""
        echo "This will start two tunnels:"
        echo "  - Next.js app (port 3000)"
        echo "  - WebSocket server (port 8080)"
        echo ""
        echo "⚠️  Make sure both services are running:"
        echo "   Terminal 1: npm run dev"
        echo "   Terminal 2: npm run server"
        echo ""
        read -p "Press Enter to continue..."
        
        echo ""
        echo "Starting Next.js tunnel (HTTPS)..."
        echo "Copy the HTTPS URL shown below and use it for your app."
        echo ""
        cloudflared tunnel --url http://localhost:3000 &
        TUNNEL1_PID=$!
        
        sleep 2
        
        echo ""
        echo "Starting WebSocket tunnel (WSS)..."
        echo "Copy the HTTPS URL shown below and use it for WSS (replace https:// with wss://)."
        echo ""
        cloudflared tunnel --url http://localhost:8080 &
        TUNNEL2_PID=$!
        
        echo ""
        echo "✅ Tunnels started!"
        echo "   Next.js tunnel PID: $TUNNEL1_PID"
        echo "   WebSocket tunnel PID: $TUNNEL2_PID"
        echo ""
        echo "To stop tunnels, run: kill $TUNNEL1_PID $TUNNEL2_PID"
        echo ""
        echo "Update your .env.local with the WSS URL from the WebSocket tunnel output."
        ;;
    2)
        echo ""
        echo "🏗️  Setting up named tunnel..."
        echo ""
        
        # Check if tunnel already exists
        TUNNEL_NAME="secruxity"
        if cloudflared tunnel list | grep -q "$TUNNEL_NAME"; then
            echo "✅ Tunnel '$TUNNEL_NAME' already exists"
        else
            echo "Creating tunnel '$TUNNEL_NAME'..."
            cloudflared tunnel create "$TUNNEL_NAME"
        fi
        
        TUNNEL_ID=$(cloudflared tunnel list | grep "$TUNNEL_NAME" | awk '{print $1}')
        
        if [ -z "$TUNNEL_ID" ]; then
            echo "❌ Failed to get tunnel ID"
            exit 1
        fi
        
        echo "✅ Tunnel ID: $TUNNEL_ID"
        echo ""
        echo "📝 Next steps:"
        echo "1. Update .cloudflared/config.yml with your tunnel ID"
        echo "2. Create DNS records in Cloudflare dashboard:"
        echo "   - CNAME: app.yourdomain.com -> $TUNNEL_ID.cfargotunnel.com"
        echo "   - CNAME: ws.yourdomain.com -> $TUNNEL_ID.cfargotunnel.com"
        echo "3. Update .env.local with:"
        echo "   NEXT_PUBLIC_WS_URL=wss://ws.yourdomain.com"
        echo "4. Run: cloudflared tunnel run $TUNNEL_NAME"
        echo ""
        ;;
    *)
        echo "❌ Invalid choice"
        exit 1
        ;;
esac

