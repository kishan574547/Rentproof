import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-bg text-navy flex items-center justify-center px-6">
      <div className="text-center">
        <p className="text-6xl font-bold text-teal">404</p>
        <h1 className="text-2xl font-semibold mt-2">Page not found</h1>
        <Link to="/" className="inline-block mt-6 text-teal font-semibold underline">
          Back to home
        </Link>
      </div>
    </main>
  );
}
