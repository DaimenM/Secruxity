import Link from "next/link";
import AnimatedTitle from "./components/AnimatedTitle";

export default function Home() {
  return (
    <div className="flex min-h-screen items-center justify-center relative overflow-hidden animated-bg" style={{ background: 'var(--background)' }}>
      <div className="flex flex-col gap-8 items-center">
        <AnimatedTitle />
        <div className="text-sm opacity-70 mt-2" style={{ color: 'var(--foreground)' }}>
          Nathan, Daimen, Aaron and Abdullah
        </div>
        <div className="flex flex-col gap-4">
          <Link
            href="/input"
            className="glass-button px-8 py-3 rounded-lg text-center font-medium"
          >
            Input
          </Link>
          <Link
            href="/output"
            className="glass-button px-8 py-3 rounded-lg text-center font-medium"
          >
            Output
          </Link>
        </div>
      </div>
    </div>
  );
}
