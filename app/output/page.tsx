"use client";

import { useState, useRef, useEffect } from "react";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8080";

export default function Output() {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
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
                videoRef.current.play().catch((err) => {
                  console.error("Error playing video:", err);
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

  return (
    <div className="min-h-screen p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-2xl mb-6 text-gray-800">Output</h1>
        
        <div className="mb-4">
          <span className={`text-sm ${isConnected ? 'text-green-600' : 'text-red-600'}`}>
            {isConnected ? "Connected - Waiting for stream..." : "Disconnected"}
          </span>
        </div>

        {error && (
          <div className="mb-4 text-red-600 text-sm">
            {error}
          </div>
        )}

        <div className="border border-gray-300 rounded bg-gray-100 p-4">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full max-w-2xl rounded"
          />
        </div>
      </div>
    </div>
  );
}

