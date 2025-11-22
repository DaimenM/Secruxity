"use client";

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

// Get WebSocket URL from environment or auto-detect (same logic as other pages)
function getWebSocketURL(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    const hostname = window.location.hostname;
    if (hostname.includes('trycloudflare.com') || hostname.includes('cfargotunnel.com')) {
      return `wss://${hostname}`;
    }
    return `wss://${hostname}:8080`;
  }
  return 'ws://localhost:8080';
}

const WS_URL = getWebSocketURL();

interface InputItem {
  id: string;
  stream: MediaStream | null;
}

export default function ViewAll() {
  const [inputs, setInputs] = useState<InputItem[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const inputStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const videoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());

  // Custom positioning: store percent-based positions so layout is responsive.
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [positions, setPositions] = useState<Record<string, { left: number; top: number; width: number }>>({});
  const draggingRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);

  // Compute default positions for N cameras (percent-based)
  const computeDefaultPositions = (n: number) => {
    const out: Array<{ left: number; top: number; width: number }> = [];
    if (n === 0) return out;

    // Helpers for common placements
    const center = (w = 60) => ({ left: 50, top: 30, width: w });
    const sidePair = (w = 45) => [{ left: 25, top: 20, width: w }, { left: 75, top: 20, width: w }];
    const topThree = (w = 30) => [{ left: 17, top: 18, width: w }, { left: 50, top: 18, width: w }, { left: 83, top: 18, width: w }];

    if (n === 1) {
      out.push(center(60));
      return out;
    }

    if (n === 2) {
      out.push(...sidePair(45));
      return out;
    }

    if (n === 3) {
      out.push(...sidePair(45));
      out.push(center(60));
      return out;
    }

    if (n === 4) {
      out.push(...topThree(30));
      // fourth centered below
      out.push({ left: 50, top: 64, width: 60 });
      return out;
    }

    // For 5+, arrange rows of up to 3: compute rows then center per-row
    const perRow = 3;
    const rows = Math.ceil(n / perRow);
    for (let r = 0; r < rows; r++) {
      const itemsInRow = Math.min(perRow, n - r * perRow);
      const rowTop = 12 + r * 36; // percent top per row
      if (itemsInRow === 1) {
        out.push({ left: 50, top: rowTop + 8, width: 60 });
      } else if (itemsInRow === 2) {
        out.push({ left: 30, top: rowTop + 6, width: 38 });
        out.push({ left: 70, top: rowTop + 6, width: 38 });
      } else {
        out.push({ left: 16, top: rowTop + 4, width: 28 });
        out.push({ left: 50, top: rowTop + 4, width: 28 });
        out.push({ left: 84, top: rowTop + 4, width: 28 });
      }
    }

    return out.slice(0, n);
  };

  // Ensure positions exist for current inputs (preserve user-placed positions)
  useEffect(() => {
    setPositions(prev => {
      const next = { ...prev };
      const defaults = computeDefaultPositions(inputs.length);
      inputs.forEach((inp, idx) => {
        if (!next[inp.id]) {
          next[inp.id] = defaults[idx] || { left: 50, top: 30, width: 60 };
        }
      });
      // Remove positions for inputs that no longer exist
      Object.keys(next).forEach(key => {
        if (!inputs.find(i => i.id === key)) delete next[key];
      });
      return next;
    });
  }, [inputs]);

  // Pointer-based dragging handlers
  const onPointerDownTile = (e: React.PointerEvent, id: string) => {
    const container = containerRef.current;
    if (!container) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const rect = container.getBoundingClientRect();
    const cur = positions[id];
    if (!cur) return;
    // compute offset in percent
    const clientX = e.clientX;
    const clientY = e.clientY;
    const offsetX = clientX - (rect.left + (cur.left / 100) * rect.width);
    const offsetY = clientY - (rect.top + (cur.top / 100) * rect.height);
    draggingRef.current = { id, offsetX, offsetY };
    // raise z-index while dragging
    const el = document.getElementById(`cam-tile-${id}`);
    if (el) el.style.zIndex = '9999';
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = draggingRef.current;
    const container = containerRef.current;
    if (!drag || !container) return;
    const rect = container.getBoundingClientRect();
    // new center point based on pointer minus offset
    const x = e.clientX - rect.left - drag.offsetX;
    const y = e.clientY - rect.top - drag.offsetY;
    const leftPct = Math.max(5, Math.min(95, (x / rect.width) * 100));
    const topPct = Math.max(5, Math.min(95, (y / rect.height) * 100));
    setPositions(prev => ({ ...prev, [drag.id]: { ...(prev[drag.id] || {}), left: leftPct, top: topPct } }));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const drag = draggingRef.current;
    if (!drag) return;
    const el = document.getElementById(`cam-tile-${drag.id}`);
    if (el) el.style.zIndex = '';
    draggingRef.current = null;
  };

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('ViewAll: connected to signaling');
      ws.send(JSON.stringify({ type: 'register', role: 'output' }));
    };

    ws.onmessage = async (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'input-list-update') {
          const newInputs: InputItem[] = data.inputs.map((i: { id: string }) => ({ id: i.id, stream: inputStreamsRef.current.get(i.id) || null }));
          setInputs(newInputs);

          // request offers for any inputs we don't yet have PC for
          data.inputs.forEach((i: { id: string }) => {
            if (!peerConnectionsRef.current.has(i.id) && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'request-offer', inputId: i.id }));
            }
          });
        } else if (data.type === 'offer') {
          const inputId = data.inputId;
          if (!inputId) return;
          let pc = peerConnectionsRef.current.get(inputId);
          if (!pc) {
            pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
            peerConnectionsRef.current.set(inputId, pc);

            pc.ontrack = (event) => {
              if (event.streams && event.streams[0]) {
                const stream = event.streams[0];
                inputStreamsRef.current.set(inputId, stream);
                setInputs(prev => {
                  const found = prev.find(p => p.id === inputId);
                  if (found) {
                    return prev.map(p => p.id === inputId ? { ...p, stream } : p);
                  }
                  return [...prev, { id: inputId, stream }];
                });
              }
            };

            pc.onicecandidate = (e) => {
              if (e.candidate && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'ice-candidate', role: 'output', inputId, candidate: e.candidate }));
              }
            };
          }

          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(JSON.stringify({ type: 'answer', inputId, answer }));
        } else if (data.type === 'ice-candidate' && data.role === 'input') {
          const inputId = data.inputId;
          const pc = inputId ? peerConnectionsRef.current.get(inputId) : null;
          if (data.candidate && pc) {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          }
        }
      } catch (err) {
        console.error('ViewAll signaling error', err);
      }
    };

    ws.onerror = (e) => console.error('ViewAll WS error', e);
    ws.onclose = () => console.log('ViewAll signaling closed');

    return () => {
      ws.close();
      peerConnectionsRef.current.forEach(pc => pc.close());
      peerConnectionsRef.current.clear();
      inputStreamsRef.current.clear();
    };
  }, []);

  // assign streams to rendered video elements
  useEffect(() => {
    inputs.forEach(inp => {
      const el = videoRefs.current.get(inp.id);
      if (el && inp.stream) {
        if (el.srcObject !== inp.stream) {
          try {
            el.srcObject = inp.stream;
            el.play().catch(() => {});
          } catch (e) {
            console.error('assign stream error', e);
          }
        }
      }
    });
  }, [inputs]);

  return (
    <div className="min-h-screen p-6 lg:p-10" style={{ background: 'var(--background)' }}>
      <div className="max-w-[1400px] mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-semibold" style={{ color: 'var(--foreground)' }}>All Cameras</h1>
            <div className="text-sm opacity-70 mt-1" style={{ color: 'var(--foreground)' }}>{inputs.length} camera{inputs.length === 1 ? '' : 's'} connected</div>
          </div>

          <div className="flex items-center gap-3">
            <Link href="/output">
              <button className="glass-button px-3 py-2 rounded-lg">Back</button>
            </Link>
            <button
              className="glass-button px-3 py-2 rounded-lg"
              onClick={() => {
                // simple zoom: open current page in new tab for larger view
                window.open(window.location.href, '_blank');
              }}
            >
              Open in New Window
            </button>
          </div>
        </div>

        <div
          ref={containerRef}
          className="relative w-full h-[72vh] rounded-lg overflow-hidden"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ background: 'transparent' }}
        >
          {inputs.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center col-span-full text-center opacity-60 text-sm rounded glass" style={{ color: 'var(--foreground)' }}>No cameras connected</div>
          )}

          {inputs.map((inp, idx) => {
            const pos = positions[inp.id] || { left: 50, top: 30, width: 60 };
            return (
              <div
                id={`cam-tile-${inp.id}`}
                key={inp.id}
                onPointerDown={(e) => onPointerDownTile(e, inp.id)}
                className="rounded-lg overflow-hidden glass-card absolute transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 shadow-lg"
                style={{
                  left: `${pos.left}%`,
                  top: `${pos.top}%`,
                  width: `${pos.width}%`,
                  minHeight: 160,
                  touchAction: 'none',
                }}
              >
                <div className="absolute left-3 top-3 z-20 px-2 py-1 rounded bg-black/40 text-xs font-mono" style={{ color: 'white' }}>{inp.id}</div>
                <div className="absolute right-3 top-3 z-20 flex gap-2">
                  <button
                    title="Open camera in new tab"
                    className="px-2 py-1 rounded bg-black/30 text-xs"
                    onClick={() => {
                      const url = `/output/view-all?focus=${encodeURIComponent(inp.id)}`;
                      window.open(url, '_blank');
                    }}
                  >
                    🔍
                  </button>
                </div>

                <div style={{ aspectRatio: '16/9', background: 'black' }}>
                  <video
                    ref={(el) => { if (el) videoRefs.current.set(inp.id, el); else videoRefs.current.delete(inp.id); }}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="p-3">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-medium" style={{ color: 'var(--foreground)' }}>Camera</div>
                    <div className="text-xs opacity-70" style={{ color: 'var(--foreground)' }}>Live</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
