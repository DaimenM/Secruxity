"use client";

import { useEffect, useRef, useState } from "react";

interface Particle {
  x: number;
  y: number;
  id: number;
  opacity: number;
  size: number;
}

export default function MouseTrail() {
  const [theme, setTheme] = useState<"dark" | "purple">("purple");
  const trailRef = useRef<HTMLDivElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const particleIdRef = useRef(0);
  const animationFrameRef = useRef<number | null>(null);
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null);

  // Read theme from DOM attribute (set by ThemeProvider)
  useEffect(() => {
    const updateTheme = () => {
      if (typeof window !== "undefined") {
        const htmlTheme = document.documentElement.getAttribute("data-theme");
        if (htmlTheme === "dark" || htmlTheme === "purple") {
          setTheme(htmlTheme);
        } else {
          // Fallback to localStorage or default
          const savedTheme = localStorage.getItem("theme") as "dark" | "purple" | null;
          setTheme(savedTheme || "purple");
        }
      }
    };

    // Initial theme read
    updateTheme();

    // Watch for theme changes via MutationObserver
    const observer = new MutationObserver(updateTheme);
    if (typeof window !== "undefined") {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const currentPos = { x: e.clientX, y: e.clientY };
      
      // Only create particle if mouse moved significantly (reduce particle spam)
      if (lastMousePosRef.current) {
        const dx = currentPos.x - lastMousePosRef.current.x;
        const dy = currentPos.y - lastMousePosRef.current.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < 5) {
          return; // Skip if mouse didn't move much
        }
      }

      lastMousePosRef.current = currentPos;

      const newParticle: Particle = {
        x: e.clientX,
        y: e.clientY,
        id: particleIdRef.current++,
        opacity: 1,
        size: 12,
      };

      particlesRef.current.push(newParticle);

      // Limit particles
      if (particlesRef.current.length > 25) {
        particlesRef.current.shift();
      }

      if (!animationFrameRef.current) {
        animate();
      }
    };

    const animate = () => {
      if (!trailRef.current) return;

      // Fade out and shrink particles
      particlesRef.current = particlesRef.current
        .map((p) => ({
          ...p,
          opacity: Math.max(0, p.opacity - 0.08),
          size: Math.max(4, p.size - 0.3),
        }))
        .filter((p) => p.opacity > 0.05);

      // Theme-aware colors
      const isPurple = theme === "purple";
      const color1 = isPurple ? "147, 51, 234" : "74, 158, 255"; // Purple or Blue
      
      // Create trail elements
      const trailHTML = particlesRef.current
        .map((particle, index) => {
          const size = particle.size;
          const blur = (particlesRef.current.length - index) * 1.5;
          const scale = 0.5 + (particle.opacity * 0.5);
          
          return `
            <div
              style="
                position: fixed;
                left: ${particle.x}px;
                top: ${particle.y}px;
                width: ${size}px;
                height: ${size}px;
                background: radial-gradient(circle, rgba(${color1}, ${particle.opacity * 0.9}) 0%, rgba(${color1}, ${particle.opacity * 0.3}) 50%, transparent 100%);
                border-radius: 50%;
                pointer-events: none;
                transform: translate(-50%, -50%) scale(${scale});
                filter: blur(${blur}px);
                z-index: 9999;
                will-change: transform, opacity;
              "
            ></div>
          `;
        })
        .join("");

      trailRef.current.innerHTML = trailHTML;

      if (particlesRef.current.length > 0) {
        animationFrameRef.current = requestAnimationFrame(animate);
      } else {
        animationFrameRef.current = null;
      }
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [theme]);

  return <div ref={trailRef} className="pointer-events-none fixed inset-0 z-[9999]" />;
}

