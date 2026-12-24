"""Sample an isolated GM52 service. Optional cgroup v2 metrics are never inferred from RSS."""
import argparse
import ctypes
import json
import mmap
import os
from pathlib import Path

def smaps(pid):
    rows = Path(f"/proc/{pid}/smaps_rollup").read_text().splitlines()
    keys = {"Rss:", "Pss:", "Pss_Anon:", "Pss_File:", "Pss_Shmem:"}
    return {name.rstrip(":").lower() + "_kib": int(value) for row in rows[1:]
            if (fields := row.split()) and (name := fields[0]) in keys
            and (value := fields[1]).isdigit()}

def cached_graph_bytes(graph):
    libc = ctypes.CDLL(None, use_errno=True)
    libc.mincore.argtypes = (ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p)
    libc.mincore.restype = ctypes.c_int
    page_size = mmap.PAGESIZE
    total = 0
    for path in sorted(graph.glob("tunisia.osrm.*")):
        with path.open("rb") as file, mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_COPY) as window:
            count = (len(window) + page_size - 1) // page_size
            address = ctypes.addressof(ctypes.c_char.from_buffer(window))
            residents = (ctypes.c_ubyte * count)()
            if libc.mincore(address, len(window), residents):
                raise OSError(ctypes.get_errno(), "mincore")
            total += sum((page & 1) for page in residents) * page_size
    return total

def cgroup_sample(path, pids):
    members = set(map(int, (path / "cgroup.procs").read_text().split()))
    if members != set(pids):
        raise ValueError("supply the dedicated service cgroup, with only gateway and engine processes")
    cpu, period = (path / "cpu.max").read_text().split()
    memory = (path / "memory.max").read_text().strip()
    if cpu == "max" or int(cpu) > int(period) or memory == "max" or int(memory) > 1024**3:
        raise ValueError("the dedicated service cgroup must be capped at 1 CPU and 1 GiB")
    fields = dict(line.split() for line in (path / "memory.stat").read_text().splitlines())
    return {
        "current_bytes": int((path / "memory.current").read_text()),
        "peak_bytes": int((path / "memory.peak").read_text()) if (path / "memory.peak").exists() else None,
        "anon_bytes": int(fields["anon"]),
        "file_bytes": int(fields["file"]),
        "kernel_bytes": int(fields["kernel"]) if "kernel" in fields else None,
    }

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("graph", type=Path)
    parser.add_argument("pids", nargs=2, type=int, metavar=("GATEWAY_PID", "ENGINE_PID"))
    parser.add_argument("--cgroup", type=Path)
    args = parser.parse_args()
    print(json.dumps({
        "processes": {pid: smaps(pid) for pid in args.pids},
        "graph_page_cache_bytes": cached_graph_bytes(args.graph),
        "dedicated_cgroup": cgroup_sample(args.cgroup, args.pids) if args.cgroup else None,
    }))
