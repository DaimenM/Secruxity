import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="flex flex-col gap-4">
        <Link
          href="/input"
          className="px-8 py-3 bg-gray-200 text-gray-800 rounded hover:bg-gray-300 transition-colors text-center"
        >
          Input
        </Link>
        <Link
          href="/output"
          className="px-8 py-3 bg-gray-200 text-gray-800 rounded hover:bg-gray-300 transition-colors text-center"
        >
          Output
        </Link>
      </div>
    </div>
  );
}
