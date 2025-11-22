"use client";

import { useState, useEffect } from "react";

export default function ThemeToggle() {
  const [mounted, setMounted] = useState(false);
  const [theme, setTheme] = useState<"dark" | "purple">("purple");

  useEffect(() => {
    setMounted(true);
    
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

  const handleToggle = () => {
    if (typeof window === "undefined") return;
    
    const currentTheme = document.documentElement.getAttribute("data-theme") || theme;
    const newTheme = currentTheme === "dark" ? "purple" : "dark";
    
    // Update DOM and localStorage
    document.documentElement.setAttribute("data-theme", newTheme);
    localStorage.setItem("theme", newTheme);
    setTheme(newTheme);
    
    // Try to trigger ThemeProvider update if it exists
    // This will work if ThemeProvider is listening to the attribute change
    window.dispatchEvent(new Event("themechange"));
  };

  if (!mounted) {
    return null;
  }

  return (
    <button
      onClick={handleToggle}
      className="glass-button px-4 py-2 text-sm rounded-lg font-medium fixed top-6 right-6 z-50"
      aria-label="Toggle theme"
      style={{ minWidth: '48px', minHeight: '48px' }}
    >
      {theme === "dark" ? "🌙" : "💜"}
    </button>
  );
}

