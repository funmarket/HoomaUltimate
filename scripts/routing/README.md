# GM52 local OSRM service

The standalone entry point is under `apps/api/src/modules/routing/infrastructure/osrm/`.
It has no imports from API bootstrap, Drive, geocoding, media, Redis or database code.
No deployment manifest or application consumer is installed by this packet.

## Pinned inputs

- Linux x86-64 [OSRM v26.11.0 CLI archive](https://github.com/e-kotov/osrm-binaries/releases/download/v26.11.0/osrm-v26.11.0-linux-x64-Release.tar.gz).
- [Geofabrik Tunisia 2026-12-06 extract](https://download.geofabrik.de/africa/tunisia/tunisia-261206.osm.pbf), replication sequence 3777, data snapshot 2026-12-06T21:21:20Z.
- `pins.ts` records SHA-256 for the archive, dataset and four executables. Graph preparation checks the pinned public-car policy checksum before extracting. The archive supplies the original car profile and its dependencies.
- OSRM code is [BSD-2-Clause](https://github.com/Project-OSRM/osrm-backend/blob/master/LICENSE.TXT). OSM data is [ODbL, © OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Retain binary notices if redistributing the package, document extract provenance and attribution, and review ODbL obligations before distributing derived graph artifacts. Keep the graph out of source control.

The local public-car overlay uses the stock motorcar access hierarchy and removes its local-access exception for explicitly restricted tags. OSRM still uses its native turn and one-way rules. The native request excludes ferries. An untagged or outdated map feature can still be wrong. Public-road fixtures are the only approved inputs for this local check.

## Build and seal a generation

From the repository root, set `OSRM_ARCHIVE`, `TUNISIA_PBF`, `GRAPH_VOLUME`,
`BUILD_SCRATCH` and `OSRM_ROUTED` to absolute local paths. The routed binary is
the verified executable extracted from the pinned archive. Create the two
storage directories, then run:

```bash
npm -w @hooma/contracts run build
npm -w @hooma/api run build
node apps/api/dist/modules/routing/infrastructure/osrm/prepare-graph.js \
  "$OSRM_ARCHIVE" "$TUNISIA_PBF" "$GRAPH_VOLUME" tunisia-a \
  scripts/routing/car-public.lua "$BUILD_SCRATCH"
```

The builder verifies inputs, extracts, partitions, customizes, copies only the
MLD serving set and writes its manifest. A completed directory is renamed into
`releases/` on the graph filesystem. Interruptions before publication can leave
an incoming directory, which never appears as an active release. The runtime
does not regenerate artifacts or fetch external data.

## Validate, select and serve

```bash
taskset -c 0 node apps/api/dist/modules/routing/infrastructure/osrm/graph-control.js \
  "$GRAPH_VOLUME" "$OSRM_ROUTED" tunisia-a
# Supply HOOMA_OSRM_TOKEN via the environment (32–256 base64url characters).
taskset -c 0 node --max-old-space-size=128 \
  apps/api/dist/modules/routing/infrastructure/osrm/serve.js \
  "$GRAPH_VOLUME" "$OSRM_ROUTED" 18952
```

Control verifies a candidate's complete inventory and hashes, then starts an
isolated native process, runs a known public route and stops the probe before
atomically writing the next-start pointer. Selection is serialized by a local
lock. A failed candidate leaves the old pointer intact. Only remove a lock left
by a terminated control process after confirming the process has stopped. Do not
edit a sealed generation in place.

The authenticated gateway and separate native child both bind to `127.0.0.1`.
Readiness becomes available after the child returns the startup probe. The
gateway exposes authenticated `GET /ready`, `GET /health` and `POST /route` only.
It bounds request bodies, concurrency, deadlines, point counts and provider
response bodies. The native child uses MLD, mmap, one thread and discarded stdout/stderr. The gateway emits fixed startup codes and
does not log request paths, bodies, credentials, provider payloads or headers.
Native OSRM still receives coordinates inside the loopback request URL. For
a future remote private boundary, trust the service namespace and explicitly
verify that network controls and every proxy/trace layer block direct native
access and redact paths. Application-level Ride authorization is a later gate.

To update, build a different ID, select it, and explicitly restart the gateway.
Existing processes pin their original validated generation. For rollback use
`graph-control ... rollback` and restart. Keep the previous sealed generation
available until the replacement is accepted. Build and candidate verification
belong outside the active service's resource cap.

## Measure locally

```bash
python3 scripts/routing/benchmark.py 18952 /absolute/path/to/public-gm51-fixtures.json
python3 scripts/routing/sample-memory.py "$GRAPH_VOLUME/releases/tunisia-a" \
  GATEWAY_PID ENGINE_PID
```

With a dedicated cgroup v2 containing only the gateway and engine processes,
run the same sample command from outside that cgroup with `--cgroup PATH`.
Require `cpu.max` of at most one core and `memory.max` of at most 1 GiB. This
reports charged anon/file/kernel memory as well as process rollups and resident
pages of the graph files. Process RSS and mincore residency are separate
observations and overlap. They do not establish cgroup peak memory on their own.
Use a cgroup memory limit for the 1 GiB check. An address-space limit is not equivalent and failed longer mmap routes in the local diagnostic run. Benchmark with ordered public geographical fixtures only. Full-vertex
polyline6 remains the preferred future compact transport. The gateway continues
to return the canonical full GeoJSON geometry.
