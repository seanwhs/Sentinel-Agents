import { Routes, Route } from "react-router-dom";
import Layout from "@/components/Layout";
import Home from "@/pages/Home";
import BookPage from "@/pages/BookPage";
import TutorialsPage from "@/pages/TutorialsPage";
import TutorialPartPage from "@/pages/TutorialPartPage";
import GamePage from "@/pages/GamePage";
import LibraryPage from "@/pages/LibraryPage";
import AboutPage from "@/pages/AboutPage";

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/books/:slug" element={<BookPage />} />
        <Route path="/tutorials" element={<TutorialsPage />} />
        <Route path="/tutorials/:slug" element={<TutorialPartPage />} />
        <Route path="/game" element={<GamePage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}

function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-6 py-32 text-center">
      <p className="text-6xl font-bold text-cyan-glow">404</p>
      <p className="mt-4 text-ink-300">
        This route does not exist. If you arrived here from GitHub Pages, the SPA
        fallback (404.html) routed you home — use the navigation above.
      </p>
    </div>
  );
}
