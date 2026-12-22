import { useEffect, useState } from "react";
import Landing from "./pages/Landing.jsx";
import Create from "./pages/Create.jsx";
import Join from "./pages/Join.jsx";
import Ticket from "./pages/Ticket.jsx";
import Staff from "./pages/Staff.jsx";
import Display from "./pages/Display.jsx";
import Poster from "./pages/Poster.jsx";
import { NotFound } from "./ui.jsx";

function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

export default function App() {
  const path = usePath();
  const [, a, b] = path.split("/");
  if (!a) return <Landing />;
  if (a === "new") return <Create />;
  if (a === "q" && b) return <Join slug={b} />;
  if (a === "t" && b) return <Ticket id={b} />;
  if (a === "staff" && b) return <Staff slug={b} />;
  if (a === "display" && b) return <Display slug={b} />;
  if (a === "poster" && b) return <Poster slug={b} />;
  return <NotFound />;
}
