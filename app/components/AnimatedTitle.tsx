"use client";

import { useEffect, useState } from "react";

export default function AnimatedTitle() {
  const [theme, setTheme] = useState<"dark" | "purple">("purple");

  useEffect(() => {
    const updateTheme = () => {
      if (typeof window !== "undefined") {
        const htmlTheme = document.documentElement.getAttribute("data-theme");
        if (htmlTheme === "dark" || htmlTheme === "purple") {
          setTheme(htmlTheme);
        } else {
          const savedTheme = localStorage.getItem("theme") as "dark" | "purple" | null;
          setTheme(savedTheme || "purple");
        }
      }
    };

    // Initial theme read
    updateTheme();

    // Watch for theme changes via MutationObserver
    const observer = new MutationObserver(() => {
      // Small delay to ensure DOM is updated
      setTimeout(updateTheme, 10);
    });

    if (typeof window !== "undefined") {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }

    // Also listen for storage changes (in case theme is changed in another tab)
    const handleStorageChange = () => {
      updateTheme();
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      observer.disconnect();
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  const word = "Secruxity";
  const letters = word.split("");

  // Theme colors - more vibrant gradients
  // More flamboyant neon palette for dark mode (adds cyan/magenta for pop)
  const darkThemeColors = [
    "#00f5ff", // Neon Cyan
    "#4a9eff", // Blue
    "#5aaeff", // Light Blue
    "#ff3ca6", // Neon Magenta
    "#8cc5ff", // Lightest Blue
  ];

  const purpleThemeColors = [
    "#9333ea", // Purple
    "#a855f7", // Light Purple
    "#c084fc", // Lighter Purple
    "#d8b4fe", // Even Lighter Purple
    "#e9d5ff", // Lightest Purple
  ];

  const colors = theme === "purple" ? purpleThemeColors : darkThemeColors;

  return (
    <>
      <h1 className="text-8xl md:text-9xl lg:text-[12rem] font-bold mb-8 tracking-tight select-none">
        {letters.map((letter, index) => {
          const colorIndex = index % colors.length;
          const nextColorIndex = (index + 1) % colors.length;

          return (
            <span
              key={`${theme}-${index}`}
              className="inline-block gradient-letter flamboyant-letter"
              style={{
                background: `linear-gradient(135deg, ${colors[colorIndex]}, ${colors[nextColorIndex]}, ${colors[(colorIndex + 2) % colors.length]})`,
                backgroundSize: "200% 200%",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
                animation: `gradientCycle 4s ease-in-out infinite`,
                animationDelay: `${index * 0.15}s`,
                textShadow: `0 0 30px ${colors[colorIndex]}40`,
                transition: "background 0.5s ease, text-shadow 0.5s ease, transform 0.3s ease",
              }}
            >
              {letter === " " ? "\u00A0" : letter}
            </span>
          );
        })}
      </h1>
    </>
  );
}

