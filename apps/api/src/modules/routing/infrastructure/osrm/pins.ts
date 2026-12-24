export const pinnedOsrm = {
  version: "v26.11.0",
  platform: "linux-x64",
  archiveSha256: "285108ada9f7ed2f460a72790b2dfc149c23368f03e54c5c860ab2a9e1630867",
  directory: "osrm-v26.11.0-linux-x64-Release",
  datasetSha256: "e856e227a6aeb4e05a65498777242166547cd3d1373fa9b6d6556b0b985c9009",
  datasetTimestamp: "2026-12-06T21:21:20Z",
  profile: "car-public-v1",
  algorithm: "mld",
  executables: {
    "osrm-extract": "d4b7a39a3318f87c96cb33ec4282146a620cbf5ad30fe874aeed3755f99199e9",
    "osrm-partition": "8353411d853d307b196d0190ce132bc46e161106f9d94f386df62d22a9478589",
    "osrm-customize": "3f2be0083aedeeb1a3d17950af7d5cbe5f8d56b16e2f7d458e8b7ce4c8426667",
    "osrm-routed": "ae02f08008d0b6811dd65d3e0ae225bb46635ecc0df354582746594f0be1da75",
  },
} as const;

// v26.11.0 MLD serving inputs observed against osrm-routed --list-inputs.
// The MLD files are mandatory here even if OSRM supports other algorithms.
export const servingFiles = [
  "cell_metrics",
  "cells",
  "datasource_names",
  "ebg_nodes",
  "edges",
  "fileIndex",
  "geometry",
  "icd",
  "maneuver_overrides",
  "mldgr",
  "names",
  "nbg_nodes",
  "partition",
  "properties",
  "ramIndex",
  "timestamp",
  "tld",
  "tls",
  "turn_duration_penalties",
  "turn_weight_penalties",
].map((suffix) => `tunisia.osrm.${suffix}`);
