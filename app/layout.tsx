import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "./contexts/ThemeContext";
import MouseTrail from "./components/MouseTrail";
import ThemeToggle from "./components/ThemeToggle";

export const metadata: Metadata = {
  title: "Secruxity",
  description: "Real-time video streaming",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <ThemeProvider>
          <MouseTrail />
          {/* <ThemeToggle /> */}
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
