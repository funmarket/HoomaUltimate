"""Benchmark the GM52 private POST boundary with a public GM51 fixture manifest."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import argparse
import http.client
import json
import math
import os
from pathlib import Path
import random
import time

def route(port, token, case):
    start = time.perf_counter()
    request = {"profile": "DRIVING", "points": [
        {"longitude": lon, "latitude": lat} for lon, lat in case["points"]
    ]}
    with closing(http.client.HTTPConnection("127.0.0.1", port, timeout=7)) as client:
        client.request("POST", "/route", json.dumps(request), {
            "Authorization": "Bearer " + token, "Content-Type": "application/json",
        })
        response = client.getresponse()
        result = json.loads(response.read())
    return case["id"], response.status, result, (time.perf_counter() - start) * 1000

def percentile(values, p):
    return round(sorted(values)[math.ceil(len(values) * p / 100) - 1], 3)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", type=int)
    parser.add_argument("fixtures", type=Path)
    args = parser.parse_args()
    token = os.environ["HOOMA_OSRM_TOKEN"]
    cases = json.loads(args.fixtures.read_text())["positive"]
    checks = [route(args.port, token, case) for case in cases]
    if any(not result.get("ok") for _, _, result, _ in checks):
        raise SystemExit(json.dumps([{"case": name, "status": status, "reason": result.get("reason")}
                                    for name, status, result, _ in checks if not result.get("ok")]))
    stats = {}
    for clients in (1, 4, 8):
        batch = cases * 10
        random.Random(52).shuffle(batch)
        with ThreadPoolExecutor(clients) as executor:
            timed = list(executor.map(lambda c: route(args.port, token, c), batch))
        good = [ms for _, status, result, ms in timed if status == 200 and result.get("ok")]
        stats[clients] = {"requests": len(timed), "success": len(good),
                          **{f"p{p}_ms": percentile(good, p) for p in (50, 95, 99) if good}}
    print(json.dumps({"positive_cases": len(checks), "concurrency": stats}, indent=2))
    if any(s["requests"] != s["success"] for s in stats.values()):
        raise SystemExit(1)
