"use client";

import { useState, useRef, useEffect } from "react";
import Link from 'next/link';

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

export default function Input() {
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [inputId, setInputId] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const isStreamingRef = useRef<boolean>(false);
  const inputIdRef = useRef<string | null>(null);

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
      // Generate unique input ID
      const id = `input-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      setInputId(id);
      inputIdRef.current = id;
      ws.send(JSON.stringify({ type: "register", role: "input", inputId: id }));
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === "registered") {
          setInputId(data.inputId);
          inputIdRef.current = data.inputId;
        } else if (data.type === "initiate-offer") {
          // Output is requesting an offer - send one if camera is streaming
          // When output refreshes, we need to create a NEW peer connection
          // Use refs to get the most current values (avoid stale closures)
          const currentInputId = inputIdRef.current;
          console.log("Received initiate-offer request", {
            isStreaming: isStreamingRef.current,
            hasStream: !!streamRef.current,
            inputId: currentInputId,
            wsReady: wsRef.current?.readyState === WebSocket.OPEN
          });

          if (isStreamingRef.current && streamRef.current && currentInputId && wsRef.current?.readyState === WebSocket.OPEN) {
            console.log("Creating new peer connection for reconnection...");
            // Close existing peer connection if it exists (output refreshed, need new connection)
            if (peerConnectionRef.current) {
              console.log("Closing existing peer connection to create new one for reconnection");
              peerConnectionRef.current.close();
              peerConnectionRef.current = null;
            }

            // Create a new peer connection
            const pc = new RTCPeerConnection({
              iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
            });
            peerConnectionRef.current = pc;

            // Add tracks to the new peer connection
            streamRef.current.getTracks().forEach((track) => {
              pc.addTrack(track, streamRef.current!);
            });

            // Handle ICE candidates for the new connection
            pc.onicecandidate = (event) => {
              if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN && currentInputId) {
                wsRef.current.send(
                  JSON.stringify({
                    type: "ice-candidate",
                    role: "input",
                    inputId: currentInputId,
                    candidate: event.candidate,
                  })
                );
              }
            };

            // Create and send offer
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            wsRef.current.send(JSON.stringify({
              type: "offer",
              offer: offer,
              inputId: currentInputId,
            }));
            console.log("Sent new offer in response to reconnection request");
          }
        } else if (data.type === "answer") {
          await peerConnectionRef.current?.setRemoteDescription(
            new RTCSessionDescription(data.answer)
          );
        } else if (data.type === "ice-candidate" && data.role === "output") {
          if (data.candidate) {
            await peerConnectionRef.current?.addIceCandidate(
              new RTCIceCandidate(data.candidate)
            );
          }
        }
      } catch (err) {
        console.error("Error handling signaling message:", err);
      }
    };

    ws.onerror = (error) => {
      console.error("WebSocket error:", error);
      // Suppress persistent error message in UI; keep console logging for debugging
      // setError("Failed to connect to signaling server");
    };

    ws.onclose = () => {
      console.log("Disconnected from signaling server");
      setIsConnected(false);
    };

    return () => {
      ws.close();
    };
  }, []);

  // Request wake lock to prevent device from sleeping
  const requestWakeLock = async () => {
    if ('wakeLock' in navigator) {
      try {
        const wakeLock = await (navigator as any).wakeLock.request('screen');
        wakeLockRef.current = wakeLock;
        console.log('Wake lock acquired - device will stay awake');

        // Handle wake lock release (e.g., user switches tabs, battery saver)
        wakeLock.addEventListener('release', () => {
          console.log('Wake lock released');
          wakeLockRef.current = null;
          // Try to reacquire if still streaming
          if (isStreamingRef.current) {
            requestWakeLock();
          }
        });
      } catch (err) {
        console.warn('Failed to acquire wake lock:', err);
        // Wake lock is optional, so we don't show an error to the user
      }
    }
  };

  // Release wake lock
  const releaseWakeLock = async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        console.log('Wake lock released');
      } catch (err) {
        console.warn('Failed to release wake lock:', err);
      }
    }
  };

  const toggleCamera = async () => {
    if (isStreaming) {
      // Turn off camera
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          track.stop();
          track.enabled = false;
        });
        streamRef.current = null;
      }
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
        peerConnectionRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      }
      // Release wake lock when stopping stream
      await releaseWakeLock();
      isStreamingRef.current = false;
      setIsStreaming(false);
      setError(null);
    } else {
      // Turn on camera
      if (!isConnected) {
        setError("Not connected to signaling server");
        return;
      }

      if (typeof navigator === "undefined") {
        setError(
          "Camera/mic not available in this browser. Try HTTPS or a supported browser."
        );
        return;
      }

      const getUserMedia =
        (navigator.mediaDevices &&
          navigator.mediaDevices.getUserMedia?.bind(navigator.mediaDevices)) ||
        (navigator as any).getUserMedia?.bind(navigator) ||
        (navigator as any).webkitGetUserMedia?.bind(navigator) ||
        (navigator as any).mozGetUserMedia?.bind(navigator) ||
        (navigator as any).msGetUserMedia?.bind(navigator);

      if (!getUserMedia) {
        setError(
          "Camera/mic not available in this browser. Try HTTPS or a supported browser."
        );
        return;
      }

      try {
        setError(null);
        const stream = await new Promise<MediaStream>((resolve, reject) => {
          const result = getUserMedia(
            { video: true, audio: true },
          );

          // Support promise-based implementations
          if (result && typeof (result as Promise<MediaStream>).then === "function") {
            (result as Promise<MediaStream>).then(resolve).catch(reject);
          }
        });

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        // Request wake lock to keep device awake while streaming
        await requestWakeLock();

        // Create peer connection
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        });
        peerConnectionRef.current = pc;

        // Add tracks to peer connection
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });

        // Handle ICE candidates
        pc.onicecandidate = (event) => {
          if (event.candidate && wsRef.current?.readyState === WebSocket.OPEN && inputIdRef.current) {
            wsRef.current.send(
              JSON.stringify({
                type: "ice-candidate",
                role: "input",
                inputId: inputIdRef.current,
                candidate: event.candidate,
              })
            );
          }
        };

        // Create and send offer
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        if (wsRef.current?.readyState === WebSocket.OPEN && inputIdRef.current) {
          wsRef.current.send(
            JSON.stringify({
              type: "offer",
              inputId: inputIdRef.current,
              offer: offer,
            })
          );
        }

        isStreamingRef.current = true;
        setIsStreaming(true);
      } catch (err) {
        setError("Failed to access camera and microphone. Please check permissions.");
        console.error("Error accessing media devices:", err);
        setIsStreaming(false);
      }
    }
  };

  // Handle visibility changes to reacquire wake lock if needed
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible' && isStreamingRef.current && !wakeLockRef.current) {
        // Reacquire wake lock if page becomes visible and we're still streaming
        await requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isStreaming]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
      // Release wake lock on unmount
      releaseWakeLock();
    };
  }, []);

  return (
    <div className="min-h-screen p-8 relative overflow-hidden" style={{ background: 'var(--background)' }}>
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-medium" style={{ color: 'var(--foreground)' }}>Input</h1>
            <div className="text-sm opacity-70 mt-1" style={{ color: 'var(--foreground)' }}>
              Nathan, Daimen, Aaron and Abdullah
            </div>
          </div>
          <Link href="/">
            <button className="glass-button px-4 py-2 rounded-lg text-sm">Back</button>
          </Link>
        </div>

        <div className="mb-4 flex gap-4 items-center flex-wrap">
          <button
            onClick={toggleCamera}
            disabled={!isConnected}
            className="glass-button px-6 py-3 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:transform-none disabled:hover:shadow-none"
          >
            {isStreaming ? "Turn off Camera" : "Turn on Camera"}
          </button>
          <span className={`text-sm font-medium px-3 py-1.5 rounded-lg glass ${isConnected ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>
            {isConnected ? "Connected" : "Disconnected"}
          </span>
        </div>

        {/* Persistent error banner suppressed to avoid confusing users
        {error && (
          <div className="mb-4 text-[#ef4444] text-sm glass rounded-lg px-4 py-3 hover-glow">
            {error}
          </div>
        )} */}

        <div className="glass-card rounded-lg p-4 hover-glow">
          {isStreaming ? (
            <div className="relative w-full rounded-lg overflow-hidden bg-black" style={{ aspectRatio: '16/9' }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />

              {/* Live badge and input id overlay */}
              <div className="absolute left-3 top-3 px-3 py-1 rounded-full bg-[#10b981] text-black text-xs font-medium">LIVE</div>
              {inputId && (
                <div className="absolute right-3 top-3 px-2 py-1 rounded bg-black/50 text-xs font-mono" style={{ color: 'var(--foreground)' }}>{inputId}</div>
              )}
            </div>
          ) : (
            <div className="w-full rounded-lg aspect-video flex items-center justify-center glass" style={{ background: 'var(--background)' }}>
              <p style={{ color: 'var(--foreground)', opacity: 0.6 }}>Camera off</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

