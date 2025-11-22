"use client";

import { useState, useRef, useEffect, useCallback } from "react";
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
  const [geminiInterval, setGeminiInterval] = useState<IntervalOption>(30);
  const [inputs, setInputs] = useState<InputStream[]>([]);
  const [currentInputIndex, setCurrentInputIndex] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [transitionDirection, setTransitionDirection] = useState<'left' | 'right'>('right');
  const [lastGeminiCaptureTime, setLastGeminiCaptureTime] = useState<string | null>(null);
  const [geminiCaptureCount, setGeminiCaptureCount] = useState(0);
  // Store analysis data per camera ID
  const cameraAnalysisRef = useRef<Map<number, { peopleCount: number; summary: string; timestamp: string; lastUpdateTime: number }>>(new Map());
  const [currentPeopleCount, setCurrentPeopleCount] = useState<number | null>(null);
  const [currentSummary, setCurrentSummary] = useState<string | null>(null);
  const [lastUpdateSeconds, setLastUpdateSeconds] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [analysisHistory, setAnalysisHistory] = useState<Array<{
    cameraId: number;
    timestamp: string;
    summary: string;
    peopleCount: number;
  }>>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hiddenVideoElementsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const inputStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const inputToCameraIdRef = useRef<Map<string, number>>(new Map());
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
          // Get current input IDs
          const currentInputIds = new Set(Array.from(inputStreamsRef.current.keys()));
          const newInputIds = new Set(data.inputs.map((input: { id: string }) => input.id));

          // Find removed inputs and clean them up
          currentInputIds.forEach(inputId => {
            if (!newInputIds.has(inputId)) {
              // Remove hidden video element
              const hiddenVideo = hiddenVideoElementsRef.current.get(inputId);
              if (hiddenVideo && hiddenVideo.parentNode) {
                hiddenVideo.parentNode.removeChild(hiddenVideo);
              }
              hiddenVideoElementsRef.current.delete(inputId);
              // Note: We keep the camera ID mapping even after disconnect to maintain folder consistency
            }
          });

          // Update list of available inputs
          const newInputs: InputStream[] = data.inputs.map((input: { id: string }) => ({
            id: input.id,
            stream: inputStreamsRef.current.get(input.id) || null,
            peerConnection: peerConnectionsRef.current.get(input.id) || null,
          }));
          setInputs(newInputs);

          // Request offers from inputs that we don't have connections for yet
          data.inputs.forEach((input: { id: string }) => {
            const inputId = input.id;
            if (!peerConnectionsRef.current.has(inputId) && ws.readyState === WebSocket.OPEN) {
              console.log(`Requesting offer from input: ${inputId}`);
              ws.send(JSON.stringify({
                type: "request-offer",
                inputId: inputId
              }));
            }
          });

          // If current index is out of bounds, reset to 0
          if (currentInputIndex >= newInputs.length && newInputs.length > 0) {
            setCurrentInputIndex(0);
          }
        } else if (data.type === "offer") {
          const inputId = data.inputId;
          if (!inputId) return;

          // Create or get peer connection for this input
          // If one already exists (e.g., from a previous connection attempt), close it first
          let pc = peerConnectionsRef.current.get(inputId);
          if (pc) {
            console.log(`Closing existing peer connection for input ${inputId} to create new one`);
            pc.close();
            peerConnectionsRef.current.delete(inputId);
          }

          // Create a new peer connection
          pc = new RTCPeerConnection({
            iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
          });
          peerConnectionsRef.current.set(inputId, pc);

          // Handle incoming stream
          pc.ontrack = (event) => {
            if (event.streams[0]) {
              const stream = event.streams[0];
              inputStreamsRef.current.set(inputId, stream);

              // Assign camera ID (1, 2, 3, etc.) based on order
              if (!inputToCameraIdRef.current.has(inputId)) {
                const cameraId = inputToCameraIdRef.current.size + 1;
                inputToCameraIdRef.current.set(inputId, cameraId);
              }

              // Create hidden video element for this stream (for capturing)
              if (!hiddenVideoElementsRef.current.has(inputId)) {
                const hiddenVideo = document.createElement('video');
                hiddenVideo.srcObject = stream;
                hiddenVideo.autoplay = true;
                hiddenVideo.playsInline = true;
                hiddenVideo.muted = true;
                hiddenVideo.style.display = 'none';
                hiddenVideo.style.width = '1px';
                hiddenVideo.style.height = '1px';
                hiddenVideo.style.position = 'absolute';
                hiddenVideo.style.opacity = '0';
                hiddenVideo.style.pointerEvents = 'none';
                document.body.appendChild(hiddenVideo);
                hiddenVideoElementsRef.current.set(inputId, hiddenVideo);

                // Wait for video to be ready
                hiddenVideo.onloadedmetadata = () => {
                  hiddenVideo.play().catch(console.error);
                };
              }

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
        // Do not set a visible UI error for transient signaling parsing errors;
        // keep console output for debugging.
      }
    };

    ws.onerror = (error) => {
      console.error("WebSocket error:", error);
      // Avoid showing a persistent error banner — status is shown in the right card.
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
      // Clean up hidden video elements
      hiddenVideoElementsRef.current.forEach(video => {
        if (video.parentNode) {
          video.parentNode.removeChild(video);
        }
      });
      hiddenVideoElementsRef.current.clear();
      inputToCameraIdRef.current.clear();
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    return () => {
      ws.close();
      peerConnectionsRef.current.forEach(pc => pc.close());
      peerConnectionsRef.current.clear();
      inputStreamsRef.current.clear();
      // Clean up hidden video elements
      hiddenVideoElementsRef.current.forEach(video => {
        if (video.parentNode) {
          video.parentNode.removeChild(video);
        }
      });
      hiddenVideoElementsRef.current.clear();
      inputToCameraIdRef.current.clear();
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

  // Function to capture frame from a specific stream
  const captureFrameFromStream = useCallback(async (stream: MediaStream, cameraId: number, inputId: string) => {
    // Use hidden video element for this stream
    let video = hiddenVideoElementsRef.current.get(inputId);

    if (!video) {
      // Create hidden video element if it doesn't exist
      video = document.createElement('video');
      video.srcObject = stream;
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true;
      video.style.display = 'none';
      video.style.width = '1px';
      video.style.height = '1px';
      video.style.position = 'absolute';
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
      document.body.appendChild(video);
      hiddenVideoElementsRef.current.set(inputId, video);

      // Wait for video to be ready
      await new Promise<void>((resolve) => {
        video!.onloadedmetadata = () => {
          video!.play().then(() => resolve()).catch(console.error);
        };
      });
    }

    // Check if video is ready
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      console.log(`Video not ready for capture (camera ${cameraId})`);
      return;
    }

    // Create canvas for this capture
    const canvas = document.createElement('canvas');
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

    // Send to API route with camera ID
    try {
      const formData = new FormData();
      formData.append('image', imageData);
      formData.append('cameraId', cameraId.toString());

      const response = await fetch('/api/capture', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();
        const timestamp = new Date().toLocaleString();
        setLastCaptureTime(timestamp);
        setCaptureCount(prev => prev + 1);
        console.log(`✅ Capture saved for cam${cameraId}: ${result.filename} at ${timestamp}`);
      } else {
        const errorText = await response.text();
        console.error(`❌ Failed to save capture for cam${cameraId}:`, response.status, errorText);
      }
    } catch (err) {
      console.error(`❌ Error capturing frame for cam${cameraId}:`, err);
    }
  }, []);

  // Function to capture frames from all active cameras
  const captureFrame = useCallback(async () => {
    const activeStreams = Array.from(inputStreamsRef.current.entries());

    if (activeStreams.length === 0) {
      console.log("No active streams to capture");
      return;
    }

    // Capture from all active streams simultaneously
    const capturePromises = activeStreams.map(([inputId, stream]) => {
      const cameraId = inputToCameraIdRef.current.get(inputId);
      if (cameraId) {
        return captureFrameFromStream(stream, cameraId, inputId);
      }
      return Promise.resolve();
    });

    await Promise.allSettled(capturePromises);
  }, [captureFrameFromStream]);

  // Function to capture frame from a specific stream and analyze with Gemini
  const captureAndAnalyzeWithGeminiFromStream = useCallback(async (stream: MediaStream, cameraId: number, inputId: string) => {
    // Use hidden video element for this stream
    let video = hiddenVideoElementsRef.current.get(inputId);

    if (!video) {
      // Create hidden video element if it doesn't exist
      video = document.createElement('video');
      video.srcObject = stream;
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true;
      video.style.display = 'none';
      video.style.width = '1px';
      video.style.height = '1px';
      video.style.position = 'absolute';
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
      document.body.appendChild(video);
      hiddenVideoElementsRef.current.set(inputId, video);

      // Wait for video to be ready
      await new Promise<void>((resolve) => {
        video!.onloadedmetadata = () => {
          video!.play().then(() => resolve()).catch(console.error);
        };
      });
    }

    // Check if video is ready
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      console.log(`Video not ready for Gemini capture (camera ${cameraId})`);
      return;
    }

    // Create canvas for this capture
    const canvas = document.createElement('canvas');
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

    // Send to Gemini API route with device number
    try {
      const formData = new FormData();
      formData.append('image', imageData);
      formData.append('deviceNumber', cameraId.toString());

      const response = await fetch('/api/gemini-capture', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();
        const timestamp = new Date().toLocaleString();
        setLastGeminiCaptureTime(timestamp);
        setGeminiCaptureCount(prev => prev + 1);

        // Store analysis data for this specific camera
        if (typeof result.peopleCount === 'number' && typeof result.summary === 'string') {
          const timestamp = new Date().toLocaleString();
          cameraAnalysisRef.current.set(cameraId, {
            peopleCount: result.peopleCount,
            summary: result.summary,
            timestamp: timestamp,
            lastUpdateTime: Date.now()
          });

          // Add to analysis history (keep last 20 entries)
          setAnalysisHistory(prev => {
            const updated = [
              {
                cameraId: cameraId,
                timestamp: timestamp,
                summary: result.summary,
                peopleCount: result.peopleCount,
              },
              ...prev,
            ];
            // Keep only last 20 entries
            return updated.slice(0, 20);
          });

          // Update displayed data immediately if this is the currently viewed camera
          // Use functional updates to get current state
          setCurrentInputIndex(currentIdx => {
            setInputs(currentInputs => {
              if (currentInputs.length > 0 && currentIdx < currentInputs.length) {
                const currentInput = currentInputs[currentIdx];
                const currentCameraId = inputToCameraIdRef.current.get(currentInput?.id || '');
                if (currentCameraId === cameraId) {
                  setCurrentPeopleCount(result.peopleCount);
                  setCurrentSummary(result.summary);
                }
              }
              return currentInputs;
            });
            return currentIdx;
          });
        }

        console.log(`✅ Gemini capture saved for Device ${cameraId}: ${result.filename} at ${timestamp}`);
        console.log(`📝 People count: ${result.peopleCount}, Summary: ${result.summary}`);
      } else {
        const errorText = await response.text();
        console.error(`❌ Failed to save Gemini capture for Device ${cameraId}:`, response.status, errorText);
      }
    } catch (err) {
      console.error(`❌ Error capturing frame with Gemini for Device ${cameraId}:`, err);
      if (err instanceof Error) {
        console.error('Error details:', err.message, err.stack);
      }
    }
  }, []);

  // Function to capture from all active devices and analyze with Gemini
  const captureAndAnalyzeWithGemini = useCallback(async () => {
    // Capture from all active input streams
    const activeStreams = Array.from(inputStreamsRef.current.entries());

    if (activeStreams.length === 0) {
      console.log("No active streams for Gemini capture");
      return;
    }

    console.log(`📸 Capturing from ${activeStreams.length} device(s) for Gemini analysis...`);

    // Capture from each device
    for (const [inputId, stream] of activeStreams) {
      const cameraId = inputToCameraIdRef.current.get(inputId) || 1;
      await captureAndAnalyzeWithGeminiFromStream(stream, cameraId, inputId);
    }
  }, [captureAndAnalyzeWithGeminiFromStream]);

  // Start Gemini capture interval based on selected interval
  const startGeminiCaptureInterval = useCallback(() => {
    // Clear any existing interval
    if (geminiCaptureIntervalRef.current) {
      clearInterval(geminiCaptureIntervalRef.current);
      geminiCaptureIntervalRef.current = null;
    }

    // If interval is null (never), don't start capturing
    if (geminiInterval === null) {
      console.log("Gemini interval set to 'never' - not starting automatic Gemini capture");
      return;
    }

    // Capture immediately
    captureAndAnalyzeWithGemini();

    // Then capture at the selected interval
    geminiCaptureIntervalRef.current = setInterval(() => {
      captureAndAnalyzeWithGemini();
    }, geminiInterval * 1000);

    console.log(`Started automatic Gemini capture every ${geminiInterval} seconds`);
  }, [captureAndAnalyzeWithGemini, geminiInterval]);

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

  // Update displayed analysis data when switching cameras
  useEffect(() => {
    if (inputs.length > 0 && currentInputIndex < inputs.length) {
      const currentInput = inputs[currentInputIndex];
      if (currentInput) {
        const currentCameraId = inputToCameraIdRef.current.get(currentInput.id);
        if (currentCameraId) {
          const analysis = cameraAnalysisRef.current.get(currentCameraId);
          if (analysis) {
            setCurrentPeopleCount(analysis.peopleCount);
            setCurrentSummary(analysis.summary);
            // Initialize last update seconds
            if (analysis.lastUpdateTime) {
              const secondsAgo = Math.floor((Date.now() - analysis.lastUpdateTime) / 1000);
              setLastUpdateSeconds(secondsAgo);
            } else {
              setLastUpdateSeconds(null);
            }
          } else {
            // No analysis data yet for this camera
            setCurrentPeopleCount(null);
            setCurrentSummary(null);
            setLastUpdateSeconds(null);
          }
        } else {
          setCurrentPeopleCount(null);
          setCurrentSummary(null);
        }
      }
    } else {
      setCurrentPeopleCount(null);
      setCurrentSummary(null);
    }
  }, [inputs, currentInputIndex]);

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

  // Restart Gemini capture interval when interval option changes
  useEffect(() => {
    if (hasStream && geminiCaptureIntervalRef.current !== null) {
      // Only restart if we're already capturing
      startGeminiCaptureInterval();
    }
  }, [geminiInterval, hasStream, startGeminiCaptureInterval]);

  // Update last update seconds counter
  useEffect(() => {
    if (inputs.length > 0 && currentInputIndex < inputs.length) {
      const currentInput = inputs[currentInputIndex];
      if (currentInput) {
        const currentCameraId = inputToCameraIdRef.current.get(currentInput.id);
        if (currentCameraId) {
          const updateInterval = setInterval(() => {
            const analysis = cameraAnalysisRef.current.get(currentCameraId);
            if (analysis && analysis.lastUpdateTime) {
              const secondsAgo = Math.floor((Date.now() - analysis.lastUpdateTime) / 1000);
              setLastUpdateSeconds(secondsAgo);
            } else {
              setLastUpdateSeconds(null);
            }
          }, 1000); // Update every second

          // Initial calculation
          const analysis = cameraAnalysisRef.current.get(currentCameraId);
          if (analysis && analysis.lastUpdateTime) {
            const secondsAgo = Math.floor((Date.now() - analysis.lastUpdateTime) / 1000);
            setLastUpdateSeconds(secondsAgo);
          } else {
            setLastUpdateSeconds(null);
          }

          return () => clearInterval(updateInterval);
        } else {
          setLastUpdateSeconds(null);
        }
      }
    } else {
      setLastUpdateSeconds(null);
    }
  }, [inputs, currentInputIndex, currentSummary, currentPeopleCount]);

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
  const switchToInput = (index: number, direction: 'left' | 'right' = 'right') => {
    if (index < 0 || index >= inputs.length) return;

    const input = inputs[index];
    if (input && input.stream && videoRef.current) {
      setTransitionDirection(direction);
      setIsTransitioning(true);

      // Fade out and switch
      setTimeout(() => {
        videoRef.current!.srcObject = input.stream;
        setCurrentInputIndex(index);
        setHasStream(true);
        videoRef.current!.play().catch((err) => {
          console.error("Error playing video:", err);
          setNeedsUserInteraction(true);
        });

        // Fade back in
        setTimeout(() => {
          setIsTransitioning(false);
        }, 50);
      }, 300);

      startCaptureInterval();
    }
  };

  const goToPrevious = useCallback(() => {
    if (inputs.length === 0) return;
    const newIndex = currentInputIndex > 0 ? currentInputIndex - 1 : inputs.length - 1;
    switchToInput(newIndex, 'left');
  }, [inputs.length, currentInputIndex, switchToInput]);

  const goToNext = useCallback(() => {
    if (inputs.length === 0) return;
    const newIndex = currentInputIndex < inputs.length - 1 ? currentInputIndex + 1 : 0;
    switchToInput(newIndex, 'right');
  }, [inputs.length, currentInputIndex, switchToInput]);

  return (
    <div className="min-h-screen p-8 relative overflow-hidden" style={{ background: 'var(--background)' }}>
      <div className="w-full flex justify-center">
        <div className="w-full max-w-[1400px] mx-auto">

        <div className="flex items-center justify-between mb-4">
          <div />
          <Link href="/">
            <button className="glass-button px-3 py-2 rounded-lg text-sm">Back</button>
          </Link>
        </div>

        <div className="flex gap-4 items-start justify-center">
          <div
            className="glass-card rounded-lg p-3 relative hover-glow"
            style={{
              // Allow video card to grow and take most of the available width
              flexGrow: 1,
              minWidth: 0,
              maxWidth: 'calc(100% - 340px)',
              // Make the video card fill the viewport height so user doesn't have to scroll
              height: 'calc(100vh - 112px)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {/* View All button overlaid at top-center of the video card */}
            <div className="absolute left-1/2 top-4 -translate-x-1/2 z-20">
              <Link href="/output/view-all">
                <button className="glass-button px-3 py-2 rounded-lg font-medium text-sm">View All Cameras</button>
              </Link>
            </div>
            {inputs.length > 1 && (
              <div className="absolute left-4 top-1/2 -translate-y-1/2 z-10">
                <button
                  onClick={goToPrevious}
                  className="glass-button px-4 py-2 rounded-lg font-medium text-xl transition-all duration-200 hover:shadow-lg"
                  aria-label="Previous camera"
                  style={{
                    opacity: isTransitioning ? 0.5 : 1,
                  }}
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
              className="w-full h-full rounded-lg object-cover transition-all duration-300"
              onClick={handlePlay}
              style={{
                display: 'block',
                opacity: isTransitioning ? 0 : 1,
                transform: isTransitioning
                  ? transitionDirection === 'right'
                    ? 'translateX(20px) scale(0.98)'
                    : 'translateX(-20px) scale(0.98)'
                  : 'translateX(0) scale(1)',
              }}
            />

            {isTransitioning && (
              <div className="absolute inset-0 flex items-center justify-center backdrop-blur-sm rounded-lg pointer-events-none"
                style={{
                  background: 'radial-gradient(circle, rgba(74, 158, 255, 0.1) 0%, rgba(0, 0, 0, 0.3) 100%)',
                }}>
                <div className="flex flex-col items-center gap-3">
                  <div className="relative w-12 h-12">
                    <div
                      className="absolute inset-0 rounded-full border-3 border-transparent"
                      style={{
                        borderTopColor: 'var(--accent)',
                        borderRightColor: 'rgba(74, 158, 255, 0.3)',
                        animation: 'spin 0.8s linear infinite',
                      }}
                    ></div>
                  </div>
                  <span className="text-sm font-medium px-3 py-1 rounded-lg backdrop-blur-md accent-gradient"
                    style={{
                      background: 'rgba(0, 0, 0, 0.4)',
                    }}>
                    Switching cameras...
                  </span>
                </div>
              </div>
            )}

            {inputs.length > 1 && (
              <div className="absolute right-4 top-1/2 -translate-y-1/2 z-10">
                <button
                  onClick={goToNext}
                  className="glass-button px-4 py-2 rounded-lg font-medium text-xl transition-all duration-200 hover:shadow-lg"
                  aria-label="Next camera"
                  style={{
                    opacity: isTransitioning ? 0.5 : 1,
                  }}
                >
                  ›
                </button>
              </div>
            )}

            {inputs.length > 1 && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10">
                <div className="glass px-4 py-2 rounded-lg transition-all duration-300 transform"
                  style={{
                    opacity: isTransitioning ? 0.5 : 1,
                    transform: isTransitioning ? 'scale(0.9)' : 'scale(1)',
                  }}>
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

          {/* Right-side info card: status, controls, counts, and analysis */}
          <div
            className="glass-card rounded-lg p-4 hover-glow"
            style={{
              width: '320px',
              flexShrink: 0,
              // Match the video card height and allow scrolling for overflow
              height: 'calc(100vh - 112px)',
              overflowY: 'auto',
            }}
          >
            <div className="mb-4">
              <h1 className="text-2xl font-medium" style={{ color: 'var(--foreground)' }}>Output</h1>
              <div className="text-sm opacity-70 mt-1" style={{ color: 'var(--foreground)' }}>
                Nathan, Daimen, Aaron and Abdullah
              </div>
            </div>

            <div className="mb-4">
              <span className={`text-sm font-medium px-3 py-1.5 rounded-lg glass ${isConnected ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>
                {isConnected ? (hasStream ? 'Connected - Stream active' : 'Connected - Waiting for stream...') : 'Disconnected'}
              </span>
            </div>

            <div className="mb-4">
              <label htmlFor="capture-interval-select" className="text-sm font-medium block mb-2" style={{ color: 'var(--foreground)' }}>
                Capture Interval
              </label>
              <select
                id="capture-interval-select"
                value={captureInterval === null ? 'never' : captureInterval}
                onChange={(e) => {
                  const value = e.target.value;
                  setCaptureInterval(value === 'never' ? null : (parseInt(value) as IntervalOption));
                }}
                className="glass-button px-3 py-2 rounded-lg font-medium text-sm w-full"
                style={{ color: 'var(--foreground)' }}
              >
                <option value="5">5 seconds</option>
                <option value="10">10 seconds</option>
                <option value="30">30 seconds</option>
                <option value="60">60 seconds</option>
                <option value="never">Never</option>
              </select>
            </div>

            <div className="mb-4">
              <label htmlFor="gemini-interval-select" className="text-sm font-medium block mb-2" style={{ color: 'var(--foreground)' }}>
                Gemini Analysis Interval
              </label>
              <select
                id="gemini-interval-select"
                value={geminiInterval === null ? 'never' : geminiInterval}
                onChange={(e) => {
                  const value = e.target.value;
                  setGeminiInterval(value === 'never' ? null : (parseInt(value) as IntervalOption));
                }}
                className="glass-button px-3 py-2 rounded-lg font-medium text-sm w-full"
                style={{ color: 'var(--foreground)' }}
              >
                <option value="5">5 seconds</option>
                <option value="10">10 seconds</option>
                <option value="30">30 seconds</option>
                <option value="60">60 seconds</option>
                <option value="never">Never</option>
              </select>
            </div>

            <div className="mb-4 flex flex-col gap-2">
              <div className="px-3 py-1.5 rounded-lg glass text-blue-400">
                <div className="text-sm font-medium">📸 Auto-capture: {captureCount} saved</div>
                {lastCaptureTime && (
                  <div className="text-xs opacity-70 mt-1">Last: {lastCaptureTime}</div>
                )}
              </div>
              <div className="px-3 py-1.5 rounded-lg glass text-purple-400">
                <div className="text-sm font-medium">🤖 Gemini: {geminiCaptureCount} analyzed</div>
                {lastGeminiCaptureTime && (
                  <div className="text-xs opacity-70 mt-1">Last: {lastGeminiCaptureTime}</div>
                )}
              </div>
            </div>

            <hr className="my-3 border-t border-gray-200/10" />

            <h2 className="text-lg font-medium mb-3" style={{ color: 'var(--foreground)' }}>
              Live Analysis {inputs.length > 0 && currentInputIndex < inputs.length ? `(Camera ${currentInputIndex + 1})` : ''}
            </h2>
            {currentPeopleCount !== null ? (
              <div className="mb-4">
                <div className="text-5xl font-bold mb-1 accent-gradient">{currentPeopleCount}</div>
                <div className="text-sm opacity-70" style={{ color: 'var(--foreground)' }}>{currentPeopleCount === 1 ? 'person' : 'people'}</div>
              </div>
            ) : (
              <div className="mb-4">
                <div className="text-5xl font-bold mb-1 opacity-50" style={{ color: 'var(--foreground)' }}>--</div>
                <div className="text-sm opacity-70" style={{ color: 'var(--foreground)' }}>waiting for analysis...</div>
              </div>
            )}

            {currentSummary && (
              <div className="mt-2">
                <div className="text-sm leading-relaxed mb-1" style={{ color: 'var(--foreground)' }}>{currentSummary}</div>
                {lastUpdateSeconds !== null && (
                  <div className="text-xs opacity-50" style={{ color: 'var(--foreground)' }}>
                    Last updated {lastUpdateSeconds}s ago
                  </div>
                )}
              </div>
            )}

            <hr className="my-4 border-t border-gray-200/10" />

            <div>
              <button
                onClick={() => setShowHistory(!showHistory)}
                className="w-full flex items-center justify-between text-sm font-medium mb-3 glass-button px-3 py-2 rounded-lg"
                style={{ color: 'var(--foreground)' }}
              >
                <h3 className="text-sm font-medium mb-3" style={{ color: 'var(--foreground)' }}>
              Analysis History {inputs.length > 0 && currentInputIndex < inputs.length ? `(Camera ${currentInputIndex + 1})` : ''}
            </h3>
                <span style={{ transform: showHistory ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                  ▼
                </span>
              </button>

              {showHistory && (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {analysisHistory.length > 0 ? (
                    analysisHistory.map((entry, index) => (
                      <div key={index} className="text-xs p-2 rounded glass hover:bg-opacity-100 transition-all"
                        style={{
                          background: 'rgba(74, 158, 255, 0.05)',
                          borderLeft: `3px solid var(--accent)`,
                        }}>
                        <div className="flex justify-between items-start gap-2 mb-1">
                          <span className="font-medium" style={{ color: 'var(--accent)' }}>
                            Camera {entry.cameraId}
                          </span>
                          <span className="opacity-60" style={{ color: 'var(--foreground)' }}>
                            {entry.peopleCount} {entry.peopleCount === 1 ? 'person' : 'people'}
                          </span>
                        </div>
                        <div className="opacity-70 text-xs mb-1" style={{ color: 'var(--foreground)' }}>
                          {entry.timestamp}
                        </div>
                        <div className="text-xs leading-tight" style={{ color: 'var(--foreground)' }}>
                          {entry.summary}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-xs opacity-50 text-center py-4" style={{ color: 'var(--foreground)' }}>
                      No analysis history yet
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  );
}
