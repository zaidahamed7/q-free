"""Live updates: every screen watching a queue gets the new state the moment it changes."""
from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger("qfree.realtime")


class Hub:
    def __init__(self) -> None:
        self.rooms: dict[str, set[WebSocket]] = defaultdict(set)

    async def join(self, slug: str, ws: WebSocket) -> None:
        await ws.accept()
        self.rooms[slug].add(ws)

    def leave(self, slug: str, ws: WebSocket) -> None:
        self.rooms[slug].discard(ws)
        if not self.rooms[slug]:
            self.rooms.pop(slug, None)

    def count(self, slug: str) -> int:
        return len(self.rooms.get(slug, ()))

    async def broadcast(self, slug: str, message: dict) -> None:
        sockets = list(self.rooms.get(slug, ()))
        if not sockets:
            return
        data = json.dumps(message, ensure_ascii=False)
        results = await asyncio.gather(*(ws.send_text(data) for ws in sockets), return_exceptions=True)
        for ws, r in zip(sockets, results):
            if isinstance(r, Exception):
                self.leave(slug, ws)


hub = Hub()
