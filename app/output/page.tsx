"use client";

import { useState, useRef, useEffect, useCallback } from "react";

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
console.debug("WS_URL used by output page:", WS_URL);

type IntervalOption = 5 | 10 | 30 | 60 | null;

interface InputStream {
  id: string;
  stream: MediaStream | null;
  peerConnection: RTCPeerConnection | null;
}

export default function Output() {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsUserInteraction, setNeedsUserInteraction] = useState(false);
  const [hasStream, setHasStream] = useState(false);
  const [lastCaptureTime, setLastCaptureTime] = useState<string | null>(null);
  const [captureCount, setCaptureCount] = useState(0);
  const [captureInterval, setCaptureInterval] = useState<IntervalOption>(5);
  const [inputs, setInputs] = useState<InputStream[]>([]);
  const [currentInputIndex, setCurrentInputIndex] = useState(0);
  const [lastGeminiCaptureTime, setLastGeminiCaptureTime] = useState<string | null>(null);
  const [geminiCaptureCount, setGeminiCaptureCount] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const inputStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const captureIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const geminiCaptureIntervalRef = useRef<NodeJS.Timeout | null>(null);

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

        if (data.type === "input-list-update") {
          // Update list of available inputs
          const newInputs: InputStream[] = data.inputs.map((input: { id: string }) => ({
            id: input.id,
            stream: inputStreamsRef.current.get(input.id) || null,
            peerConnection: peerConnectionsRef.current.get(input.id) || null,
          }));
          setInputs(newInputs);

          // If current index is out of bounds, reset to 0
          if (currentInputIndex >= newInputs.length && newInputs.length > 0) {
            setCurrentInputIndex(0);
          }
        } else if (data.type === "offer") {
          const inputId = data.inputId;
          if (!inputId) return;

          // Create or get peer connection for this input
          let pc = peerConnectionsRef.current.get(inputId);
          if (!pc) {
            pc = new RTCPeerConnection({
              iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
            });
            peerConnectionsRef.current.set(inputId, pc);

            // Handle incoming stream
            pc.ontrack = (event) => {
              if (event.streams[0]) {
                const stream = event.streams[0];
                inputStreamsRef.current.set(inputId, stream);

                // Update inputs state
                setInputs(prev => {
                  const updated = prev.map(inp =>
                    inp.id === inputId ? { ...inp, stream } : inp
                  );
                  // If input doesn't exist, add it
                  if (!updated.find(inp => inp.id === inputId)) {
                    updated.push({ id: inputId, stream, peerConnection: pc || null });
                  }
                  return updated;
                });

                // If this is the first input or matches current, switch to it
                const currentInput = inputs.length > 0 ? inputs[currentInputIndex] : null;
                if (!currentInput || inputId === currentInput.id) {
                  if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    setHasStream(true);
                    videoRef.current.play().catch((err) => {
                      console.error("Error playing video:", err);
                      setNeedsUserInteraction(true);
                    });
                    // Start capture will be handled by the effect
                  }
                }
              }

              // Try to play; AbortError can happen if src changes quickly.
              const tryPlay = async (attempt = 0) => {
                try {
                  await videoRef.current!.play();
                  setNeedsUserInteraction(false);
                } catch (err: any) {
                  console.error("Error playing video:", err);
                  // If the error is an AbortError, retry a few times with small backoff
                  const isAbort = err && (err.name === "AbortError" || /AbortError/.test(String(err)));
                  if (isAbort && attempt < 3) {
                    setTimeout(() => tryPlay(attempt + 1), 150 * (attempt + 1));
                    return;
                  }

                  // If play is blocked (NotAllowedError) or still failing, request user interaction
                  setNeedsUserInteraction(true);
                }
              };

              tryPlay();

              // Start capturing frames when stream is active
              startCaptureInterval();
            };

            // Handle ICE candidates
            pc.onicecandidate = (event) => {
              if (event.candidate && ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: "ice-candidate",
                    role: "output",
                    inputId: inputId,
                    candidate: event.candidate,
                  })
                );
              }
            };
          }

          // Set remote description and create answer
          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          ws.send(
            JSON.stringify({
              type: "answer",
              inputId: inputId,
              answer: answer,
            })
          );
        } else if (data.type === "ice-candidate" && data.role === "input") {
          const inputId = data.inputId;
          const pc = inputId ? peerConnectionsRef.current.get(inputId) : null;
          if (data.candidate && pc) {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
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
      setHasStream(false);
      stopCaptureInterval();
      stopGeminiCaptureInterval();
      // Close all peer connections
      peerConnectionsRef.current.forEach(pc => pc.close());
      peerConnectionsRef.current.clear();
      inputStreamsRef.current.clear();
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    return () => {
      ws.close();
      peerConnectionsRef.current.forEach(pc => pc.close());
      peerConnectionsRef.current.clear();
      inputStreamsRef.current.clear();
      // Cleanup capture interval
      if (captureIntervalRef.current) {
        clearInterval(captureIntervalRef.current);
      }
      // Cleanup Gemini capture interval
      if (geminiCaptureIntervalRef.current) {
        clearInterval(geminiCaptureIntervalRef.current);
      }
    };
  }, []);

  // Function to capture frame from video
  const captureFrame = useCallback(async () => {
    if (!videoRef.current) {
      console.log("No video element");
      return;
    }

    const video = videoRef.current;

    // Check if video is ready (more lenient check - don't require hasStream state)
    if (!video.srcObject || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      console.log("Video not ready for capture", {
        hasSrcObject: !!video.srcObject,
        readyState: video.readyState,
        dimensions: `${video.videoWidth}x${video.videoHeight}`
      });
      return;
    }

    // Create canvas if it doesn't exist
    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }

    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      console.error("Failed to get canvas context");
      return;
    }

    // Draw video frame to canvas
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Convert canvas to base64 image
    const imageData = canvas.toDataURL('image/png');

    // Send to API route
    try {
      const formData = new FormData();
      formData.append('image', imageData);

      const response = await fetch('/api/capture', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();
        const timestamp = new Date().toLocaleString();
        setLastCaptureTime(timestamp);
        setCaptureCount(prev => prev + 1);
        console.log(`✅ Capture saved: ${result.filename} at ${timestamp}`);
      } else {
        const errorText = await response.text();
        console.error('❌ Failed to save capture:', response.status, errorText);
      }
    } catch (err) {
      console.error('❌ Error capturing frame:', err);
    }
  }, []);

  // Function to capture frame and analyze with Gemini
  const captureAndAnalyzeWithGemini = useCallback(async () => {
    if (!videoRef.current) {
      console.log("No video element for Gemini capture");
      return;
    }

    const video = videoRef.current;

    // Check if video is ready
    if (!video.srcObject || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      console.log("Video not ready for Gemini capture");
      return;
    }

    // Create canvas if it doesn't exist
    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }

    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      console.error("Failed to get canvas context for Gemini capture");
      return;
    }

    // Draw video frame to canvas
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Convert canvas to base64 image
    const imageData = canvas.toDataURL('image/png');

    // Send to Gemini API route
    try {
      const formData = new FormData();
      formData.append('image', imageData);

      const response = await fetch('/api/gemini-capture', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();
        const timestamp = new Date().toLocaleString();
        setLastGeminiCaptureTime(timestamp);
        setGeminiCaptureCount(prev => prev + 1);
        console.log(`✅ Gemini capture saved: ${result.filename} at ${timestamp}`);
        console.log(`📝 Summary: ${result.summary}`);
      } else {
        const errorText = await response.text();
        console.error('❌ Failed to save Gemini capture:', response.status, errorText);
        console.error('Response details:', { status: response.status, statusText: response.statusText });
      }
    } catch (err) {
      console.error('❌ Error capturing frame with Gemini:', err);
      if (err instanceof Error) {
        console.error('Error details:', err.message, err.stack);
      }
    }
  }, []);

  // Start Gemini capture interval (every 30 seconds)
  const startGeminiCaptureInterval = useCallback(() => {
    // Clear any existing interval
    if (geminiCaptureIntervalRef.current) {
      clearInterval(geminiCaptureIntervalRef.current);
      geminiCaptureIntervalRef.current = null;
    }

    // Capture immediately
    captureAndAnalyzeWithGemini();

    // Then capture every 30 seconds
    geminiCaptureIntervalRef.current = setInterval(() => {
      captureAndAnalyzeWithGemini();
    }, 30000); // 30 seconds

    console.log("Started automatic Gemini capture every 30 seconds");
  }, [captureAndAnalyzeWithGemini]);

  // Stop Gemini capture interval
  const stopGeminiCaptureInterval = () => {
    if (geminiCaptureIntervalRef.current) {
      clearInterval(geminiCaptureIntervalRef.current);
      geminiCaptureIntervalRef.current = null;
      console.log("Stopped automatic Gemini capture");
    }
  };

  // Start capture interval based on selected interval
  const startCaptureInterval = useCallback(() => {
    // Clear any existing interval
    if (captureIntervalRef.current) {
      clearInterval(captureIntervalRef.current);
      captureIntervalRef.current = null;
    }

    // If interval is null (never), don't start capturing
    if (captureInterval === null) {
      console.log("Capture interval set to 'never' - not starting automatic capture");
      return;
    }

    // Capture immediately on stream start
    captureFrame();

    // Then capture at the selected interval
    captureIntervalRef.current = setInterval(() => {
      captureFrame();
    }, captureInterval * 1000);

    console.log(`Started automatic capture every ${captureInterval} seconds`);
  }, [captureFrame, captureInterval]);

  // Stop capture interval
  const stopCaptureInterval = () => {
    if (captureIntervalRef.current) {
      clearInterval(captureIntervalRef.current);
      captureIntervalRef.current = null;
      console.log("Stopped automatic capture");
    }
  };

  // Restart capture interval when interval option changes
  useEffect(() => {
    if (hasStream && captureIntervalRef.current !== null) {
      // Only restart if we're already capturing
      startCaptureInterval();
    }
  }, [captureInterval, hasStream, startCaptureInterval]);

  // Start Gemini capture interval when stream becomes active
  useEffect(() => {
    if (hasStream) {
      startGeminiCaptureInterval();
    } else {
      stopGeminiCaptureInterval();
    }
    return () => {
      stopGeminiCaptureInterval();
    };
  }, [hasStream, startGeminiCaptureInterval]);

  // Monitor video element for stream (fallback if WebSocket fails but video still works)
  useEffect(() => {
    const checkVideoStream = () => {
      if (videoRef.current) {
        const video = videoRef.current;
        const hasVideoStream = video.srcObject !== null &&
                              video.readyState >= 2 &&
                              video.videoWidth > 0 &&
                              video.videoHeight > 0;

        if (hasVideoStream && !hasStream) {
          console.log("Detected video stream (fallback detection)");
          setHasStream(true);
          // Start capture if not already started
          if (!captureIntervalRef.current) {
            startCaptureInterval();
          }
        } else if (!hasVideoStream && hasStream) {
          setHasStream(false);
          stopCaptureInterval();
        }
      }
    };

    // Check immediately and then periodically
    checkVideoStream();
    const interval = setInterval(checkVideoStream, 1000); // Check every second

    return () => {
      clearInterval(interval);
    };
  }, [hasStream, startCaptureInterval]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCaptureInterval();
      stopGeminiCaptureInterval();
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

  // Switch to a different input
  const switchToInput = (index: number) => {
    if (index < 0 || index >= inputs.length) return;

    const input = inputs[index];
    if (input && input.stream && videoRef.current) {
      videoRef.current.srcObject = input.stream;
      setCurrentInputIndex(index);
      setHasStream(true);
      videoRef.current.play().catch((err) => {
        console.error("Error playing video:", err);
        setNeedsUserInteraction(true);
      });
      startCaptureInterval();
    }
  };

  const goToPrevious = useCallback(() => {
    if (inputs.length === 0) return;
    const newIndex = currentInputIndex > 0 ? currentInputIndex - 1 : inputs.length - 1;
    switchToInput(newIndex);
  }, [inputs.length, currentInputIndex, switchToInput]);

  const goToNext = useCallback(() => {
    if (inputs.length === 0) return;
    const newIndex = currentInputIndex < inputs.length - 1 ? currentInputIndex + 1 : 0;
    switchToInput(newIndex);
  }, [inputs.length, currentInputIndex, switchToInput]);

  return (
    <div className="min-h-screen p-8 relative overflow-hidden flex items-center justify-center" style={{ background: 'var(--background)' }}>
      <div className="w-full max-w-4xl">
        <h1 className="text-2xl mb-6 font-medium text-center" style={{ color: 'var(--foreground)' }}>Output</h1>

        <div className="mb-4 flex gap-4 items-center justify-center flex-wrap">
          <span className={`text-sm font-medium px-3 py-1.5 rounded-lg glass ${isConnected ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>
            {isConnected
              ? (hasStream ? "Connected - Stream active" : "Connected - Waiting for stream...")
              : "Disconnected"}
          </span>

          {hasStream && (
            <div className="flex items-center gap-2">
              <label htmlFor="capture-interval-select" className="text-sm font-medium" style={{ color: 'var(--foreground)' }}>
                Capture Interval:
              </label>
              <select
                id="capture-interval-select"
                value={captureInterval === null ? "never" : captureInterval}
                onChange={(e) => {
                  const value = e.target.value;
                  setCaptureInterval(value === "never" ? null : (parseInt(value) as IntervalOption));
                }}
                className="glass-button px-3 py-2 rounded-lg font-medium text-sm"
                style={{ color: 'var(--foreground)' }}
              >
                <option value="5">5 seconds</option>
                <option value="10">10 seconds</option>
                <option value="30">30 seconds</option>
                <option value="60">60 seconds</option>
                <option value="never">Never</option>
              </select>
            </div>
          )}

          {videoRef.current?.srcObject && (
            <>
              <span className="text-sm font-medium px-3 py-1.5 rounded-lg glass text-blue-400">
                📸 Auto-capture: {captureCount} saved
              </span>
              <span className="text-sm font-medium px-3 py-1.5 rounded-lg glass text-purple-400">
                🤖 Gemini: {geminiCaptureCount} analyzed
              </span>
            </>
          )}
          {lastCaptureTime && (
            <span className="text-xs px-2 py-1 rounded glass opacity-70">
              Last capture: {lastCaptureTime}
            </span>
          )}
          {lastGeminiCaptureTime && (
            <span className="text-xs px-2 py-1 rounded glass opacity-70">
              Last Gemini: {lastGeminiCaptureTime}
            </span>
          )}
        </div>

        {error && (
          <div className="mb-4 text-[#ef4444] text-sm glass rounded-lg px-4 py-3 hover-glow">
            {error}
          </div>
        )}

        <div className="glass-card rounded-lg p-4 relative hover-glow">
          {inputs.length > 1 && (
            <div className="absolute left-4 top-1/2 -translate-y-1/2 z-10">
              <button
                onClick={goToPrevious}
                className="glass-button px-4 py-2 rounded-lg font-medium text-xl"
                aria-label="Previous camera"
              >
                ‹
              </button>
            </div>
          )}

          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full rounded-lg mx-auto block max-h-[70vh]"
            onClick={handlePlay}
          />

          {inputs.length > 1 && (
            <div className="absolute right-4 top-1/2 -translate-y-1/2 z-10">
              <button
                onClick={goToNext}
                className="glass-button px-4 py-2 rounded-lg font-medium text-xl"
                aria-label="Next camera"
              >
                ›
              </button>
            </div>
          )}

          {inputs.length > 1 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10">
              <div className="glass px-4 py-2 rounded-lg">
                <span className="text-sm font-medium" style={{ color: 'var(--foreground)' }}>
                  Camera {currentInputIndex + 1} of {inputs.length}
                </span>
              </div>
            </div>
          )}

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

