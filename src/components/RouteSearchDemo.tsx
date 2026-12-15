"use client";

import { useEffect, useRef, useState } from "react";
import { shortestPathSearch, type SearchEdge } from "@/lib/dijkstra";

const NODES = [[38, 104], [133, 49], [131, 168], [213, 104], [276, 41], [291, 168],
  [377, 93], [452, 47], [464, 169], [543, 103]] as const;
const EDGES: readonly SearchEdge[] = [[0,1,4],[0,2,6],[1,3,3],[1,4,9],[2,3,2],[2,5,4],
  [3,4,4],[3,5,6],[3,6,6],[4,6,2],[4,7,8],[5,6,3],[5,8,7],[6,7,2],[6,8,3],[7,9,5],[8,9,3]];
const SEARCH = shortestPathSearch(EDGES, NODES.length, 0, NODES.length - 1);

export function RouteSearchDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(false);
  const [frame, setFrame] = useState(0);
  const [run, setRun] = useState(0);
  const finished = frame >= SEARCH.visited.length;

  useEffect(() => {
    if (!open) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFrame(SEARCH.visited.length);
      return;
    }
    setFrame(0);
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      setFrame(step);
      if (step >= SEARCH.visited.length) window.clearInterval(timer);
    }, 170);
    return () => window.clearInterval(timer);
  }, [open, run]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context || !open) return;
    const visited = new Set(SEARCH.visited.slice(0, frame));
    const bestEdges = new Set(SEARCH.path.slice(1).map((node, index) =>
      [node, SEARCH.path[index]].sort((a, b) => a - b).join("-"),
    ));
    context.clearRect(0, 0, 582, 213);
    context.lineCap = "round";
    for (const [from, to, weight] of EDGES) {
      const [x1, y1] = NODES[from];
      const [x2, y2] = NODES[to];
      const best = finished && bestEdges.has([from, to].sort((a, b) => a - b).join("-"));
      context.strokeStyle = best ? "#0069dc" : visited.has(from) || visited.has(to) ? "#8cbaf4" : "#d9dfe9";
      context.lineWidth = best ? 5 : 2;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
      context.font = "13px system-ui";
      context.fillStyle = "#465670";
      context.textAlign = "center";
      context.fillText(String(weight), (x1 + x2) / 2, (y1 + y2) / 2 - 5);
    }
    NODES.forEach(([x, y], index) => {
      const active = visited.has(index);
      context.beginPath();
      context.arc(x, y, index === 0 || index === NODES.length - 1 ? 11 : 7, 0, Math.PI * 2);
      context.fillStyle = active ? "#0069dc" : "#fff";
      context.fill();
      context.strokeStyle = active ? "#0069dc" : "#b7c3d4";
      context.lineWidth = 2;
      context.stroke();
    });
    context.fillStyle = "#263750";
    context.font = "600 13px system-ui";
    context.fillText("Start", NODES[0][0], 137);
    context.fillText("Venue", NODES.at(-1)![0], 137);
  }, [frame, finished, open]);

  return (
    <details className="plan-details route-search-demo" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>How routes are found <span>Dijkstra demo</span></summary>
      {open && (
        <div className="plan-details__body">
          <p>Example network. Dijkstra visits junctions in order of their cost from the start and finds the lowest-cost path to the venue.</p>
          <canvas ref={canvas} width={582} height={213} role="img" aria-label="Animated search on an example route network" />
          <div className="route-search-demo__controls">
            <span aria-live="polite">{finished ? `Shortest route cost: ${SEARCH.cost}` : `Checking junctions · ${frame} visited`}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRun((value) => value + 1)}>Replay example</button>
          </div>
        </div>
      )}
    </details>
  );
}
