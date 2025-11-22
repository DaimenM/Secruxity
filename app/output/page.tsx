"use client";

import { useState, useRef, useEffect } from "react";

// Get WebSocket URL from environment or auto-detect
function getWebSocketURL(): string {
  // If explicitly set, use it
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }
  
  // Auto-detect: if we're on HTTPS, use WSS on the same hostname
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    const hostname = window.location.hostname;
    // If it's a Cloudflare tunnel (trycloudflare.com), use the same hostname for WSS
    if (hostname.includes("trycloudflare.com") || hostname.includes("cfargotunnel.com")) {
      return `wss://${hostname}`;
    }
    // For other HTTPS sites, assume WebSocket is on the same hostname
    return `wss://${hostname}:8080`;
  }
  
  // Default: localhost for local development
  return "ws://localhost:8080";
}

const WS_URL = getWebSocketURL();

export default function Output() {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsUserInteraction, setNeedsUserInteraction] = useState(false);
  const [hasStream, setHasStream] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    // Warn if on HTTPS but no explicit WebSocket URL is set
    if (typeof window !== "undefined" && 
        window.location.protocol === "https:" && 
        !process.env.NEXT_PUBLIC_WS_URL) {
      console.warn(
        "⚠️ Running on HTTPS but NEXT_PUBLIC_WS_URL is not set. " +
        "If using Cloudflare tunnels with separate URLs, set NEXT_PUBLIC_WS_URL in .env.local " +
        "with the WSS URL from your WebSocket tunnel (e.g., wss://xyz-456.trycloudflare.com)"
      );
    }
    
    // Connect to signaling server
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log("Connected to signaling server");
      setIsConnected(true);
      ws.send(JSON.stringify({ type: "register", role: "output" }));
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === "offer") {
          // Create peer connection if it doesn't exist
          if (!peerConnectionRef.current) {
            const pc = new RTCPeerConnection({
              iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
            });
            peerConnectionRef.current = pc;

            // Handle incoming stream
            pc.ontrack = (event) => {
              if (videoRef.current && event.streams[0]) {
                videoRef.current.srcObject = event.streams[0];
                setHasStream(true);
                videoRef.current.play().catch((err) => {
                  console.error("Error playing video:", err);
                  setNeedsUserInteraction(true);
                });
              }
            };

            // Handle ICE candidates
            pc.onicecandidate = (event) => {
              if (event.candidate && ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: "ice-candidate",
                    role: "output",
                    candidate: event.candidate,
                  })
                );
              }
            };
          }

          // Set remote description and create answer
          await peerConnectionRef.current.setRemoteDescription(
            new RTCSessionDescription(data.offer)
          );

          const answer = await peerConnectionRef.current.createAnswer();
          await peerConnectionRef.current.setLocalDescription(answer);

          ws.send(
            JSON.stringify({
              type: "answer",
              answer: answer,
            })
          );
        } else if (data.type === "ice-candidate" && data.role === "input") {
          if (data.candidate && peerConnectionRef.current) {
            await peerConnectionRef.current.addIceCandidate(
              new RTCIceCandidate(data.candidate)
            );
          }
        }
      } catch (err) {
        console.error("Error handling signaling message:", err);
        setError("Failed to establish connection");
      }
    };

    ws.onerror = (error) => {
      console.error("WebSocket error:", error);
      setError("Failed to connect to signaling server");
    };

    ws.onclose = () => {
      console.log("Disconnected from signaling server");
      setIsConnected(false);
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
        peerConnectionRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    return () => {
      ws.close();
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
    };
  }, []);

  const handlePlay = async () => {
    if (videoRef.current) {
      try {
        await videoRef.current.play();
        setNeedsUserInteraction(false);
      } catch (err) {
        console.error("Error playing video:", err);
      }
    }
  };

  return (
    <div className="min-h-screen p-8 relative overflow-hidden" style={{ background: 'var(--background)' }}>
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl mb-6 font-medium" style={{ color: 'var(--foreground)' }}>Output</h1>
        
        <div className="mb-4">
          <span className={`text-sm font-medium px-3 py-1.5 rounded-lg glass ${isConnected ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>
            {isConnected 
              ? (hasStream ? "Connected - Stream active" : "Connected - Waiting for stream...")
              : "Disconnected"}
          </span>
        </div>

        {error && (
          <div className="mb-4 text-[#ef4444] text-sm glass rounded-lg px-4 py-3 hover-glow">
            {error}
          </div>
        )}

        <div className="glass-card rounded-lg p-4 relative hover-glow">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full max-w-2xl rounded-lg"
            onClick={handlePlay}
          />
          {needsUserInteraction && (
            <div className="absolute inset-0 flex items-center justify-center glass rounded-lg">
              <button
                onClick={handlePlay}
                className="glass-button px-6 py-3 rounded-lg font-medium"
              >
                Click to Play
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

