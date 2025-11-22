"use client";

import ThemeToggle from "./ThemeToggle";
import { usePathname } from "next/navigation";

export default function ThemeToggleWrapper() {
  const pathname = usePathname();

  // Only show the toggle on the home page
  if (pathname !== "/") return null;

  return <ThemeToggle />;
}
