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

  // no custom absolute layout — we'll compute grid placement per index below

  // Compute grid placement based on index and total following requested pattern
  const getGridPlacement = (index: number, total: number) => {
    // grid with 3 columns; columns numbered 1..3
    // default: place items left-to-right top-to-bottom but remap for special cases
    if (total === 1) return { gridColumn: '2 / span 1', gridRow: '1' };
    if (total === 2) {
      return index === 0 ? { gridColumn: '1', gridRow: '1' } : { gridColumn: '3', gridRow: '1' };
    }
    if (total === 3) {
      if (index === 0) return { gridColumn: '1', gridRow: '1' };
      if (index === 1) return { gridColumn: '3', gridRow: '1' };
      return { gridColumn: '2', gridRow: '2' };
    }
    if (total === 4) {
      if (index === 0) return { gridColumn: '1', gridRow: '1' };
      if (index === 1) return { gridColumn: '2', gridRow: '1' };
      if (index === 2) return { gridColumn: '3', gridRow: '1' };
      return { gridColumn: '2', gridRow: '2' };
    }

    // total >=5: fill rows of up to 3, center each row
    const perRow = 3;
    const row = Math.floor(index / perRow) + 1;
    const posInRow = index % perRow; // 0..2
    return { gridColumn: `${posInRow + 1}`, gridRow: `${row}` };
  };

  // dragging/resizing removed — static grid placement only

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
    <div className="h-screen flex flex-col overflow-hidden" style={{ background: 'var(--background)' }}>
      <div className="flex-shrink-0 p-4 lg:p-6">
        <div className="max-w-[1400px] mx-auto">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl lg:text-3xl font-semibold" style={{ color: 'var(--foreground)' }}>All Cameras</h1>
              <div className="text-xs lg:text-sm opacity-70 mt-1" style={{ color: 'var(--foreground)' }}>{inputs.length} camera{inputs.length === 1 ? '' : 's'} connected</div>
            </div>

            <div className="flex items-center gap-2 lg:gap-3">
              <Link href="/output">
                <button className="glass-button px-3 py-2 rounded-lg text-sm">Back</button>
              </Link>
              <button
                className="glass-button px-3 py-2 rounded-lg text-sm"
                onClick={() => {
                  // simple zoom: open current page in new tab for larger view
                  window.open(window.location.href, '_blank');
                }}
              >
                Open in New Window
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden p-4 lg:p-6 pt-0 lg:pt-0">
        <div className="max-w-[1400px] mx-auto h-full">
          <div className="grid gap-2 lg:gap-3 h-full" style={{ gridTemplateColumns: '1fr 1fr 1fr', gridAutoRows: 'minmax(180px, auto)' }}>
            {inputs.length === 0 && (
              <div className="col-span-full text-center opacity-60 text-sm py-12 rounded glass" style={{ color: 'var(--foreground)' }}>No cameras connected</div>
            )}

<<<<<<< HEAD
            {inputs.map(inp => (
              <div key={inp.id} className="rounded-lg overflow-hidden glass-card relative flex flex-col" style={{ maxHeight: '100%' }}>
                <div className="absolute left-2 top-2 z-20 px-1.5 py-0.5 rounded bg-black/40 text-[10px] font-mono" style={{ color: 'white' }}>{inp.id}</div>
                <div className="absolute right-2 top-2 z-20 flex gap-1">
                  <button
                    title="Open camera in new tab"
                    className="px-1.5 py-0.5 rounded bg-black/30 text-[10px]"
                    onClick={() => {
                      // open a focused view for this camera id (could be extended later)
                      const url = `/output/view-all?focus=${encodeURIComponent(inp.id)}`;
                      window.open(url, '_blank');
                    }}
                  >
                    🔍
                  </button>
                </div>

                <div style={{ aspectRatio: '16/9', background: 'black', flexShrink: 0, minHeight: 0 }}>
                  <video
                    ref={(el) => { if (el) videoRefs.current.set(inp.id, el); else videoRefs.current.delete(inp.id); }}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="p-1.5 lg:p-2 flex-shrink-0">
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] lg:text-xs font-medium" style={{ color: 'var(--foreground)' }}>Camera</div>
                    <div className="text-[10px] opacity-70" style={{ color: 'var(--foreground)' }}>Live</div>
                  </div>
                </div>
              </div>
            ))}
=======
            {inputs.map((inp, idx) => {
              const placement = getGridPlacement(idx, inputs.length);
              return (
                <div
                  key={inp.id}
                  className="rounded-lg overflow-hidden glass-card relative flex flex-col"
                  style={{
                    gridColumn: placement.gridColumn,
                    gridRow: placement.gridRow,
                    maxHeight: '100%',
                  }}
                >
                  <div className="absolute left-2 top-2 z-20 px-1.5 py-0.5 rounded bg-black/40 text-[10px] font-mono" style={{ color: 'white' }}>{inp.id}</div>
                  <div className="absolute right-2 top-2 z-20 flex gap-1">
                    <button
                      title="Open camera in new tab"
                      className="px-1.5 py-0.5 rounded bg-black/30 text-[10px]"
                      onClick={() => {
                        const url = `/output/view-all?focus=${encodeURIComponent(inp.id)}`;
                        window.open(url, '_blank');
                      }}
                    >
                      🔍
                    </button>
                  </div>

                  <div style={{ aspectRatio: '16/9', background: 'black', flexShrink: 0, minHeight: 0 }}>
                    <video
                      ref={(el) => { if (el) videoRefs.current.set(inp.id, el); else videoRefs.current.delete(inp.id); }}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="p-1.5 lg:p-2 flex-shrink-0">
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] lg:text-xs font-medium" style={{ color: 'var(--foreground)' }}>Camera</div>
                      <div className="text-[10px] opacity-70" style={{ color: 'var(--foreground)' }}>Live</div>
                    </div>
                  </div>
                </div>
              );
            })}
>>>>>>> 1580b32c351878ad8fd1e212fde7e3fbfd6bcd60
          </div>
        </div>
      </div>
    </div>
  );
}
