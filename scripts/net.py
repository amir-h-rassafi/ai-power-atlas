"""One way to download, shared by the daily and weekly jobs. Short outages are retried, so they do not cost a whole cycle."""

from __future__ import annotations

import time
import urllib.error
import urllib.request

from config import USER_AGENT

PAUSES = (3, 15)  # seconds before the second and third try


def get(url: str, data: bytes | None = None, timeout: int = 90) -> bytes:
    headers = {"User-Agent": USER_AGENT}
    if data:
        headers["Content-Type"] = "application/json"
    pauses = PAUSES if timeout <= 120 else ()  # very large files get one try, to stay inside the job's time limit
    for pause in (*pauses, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as err:
            if err.code < 500 or pause is None:  # 4xx will not fix itself; 429 is handled by get_paced
                raise
        except OSError:
            if pause is None:
                raise
        time.sleep(pause)
    raise AssertionError("unreachable")
