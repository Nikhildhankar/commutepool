#!/usr/bin/env bash
set -euo pipefail

# Prepares the Chhattisgarh OSM extract for OSRM (MLD algorithm) into ./osrm-data/
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="$ROOT_DIR/osrm-data"
PBF_SOURCE_URL="https://download.geofabrik.de/asia/india/central-zone-latest.osm.pbf"
RAW_PBF="$DATA_DIR/central-zone-latest.osm.pbf"
TARGET_NAME="chhattisgarh-latest"
TARGET_PBF="$DATA_DIR/${TARGET_NAME}.osm.pbf"
OSRM_IMAGE="ghcr.io/project-osrm/osrm-backend:latest"

mkdir -p "$DATA_DIR"

if [ ! -f "$RAW_PBF" ]; then
  echo "Downloading Geofabrik central-zone-latest.osm.pbf..."
  curl -fL "$PBF_SOURCE_URL" -o "$RAW_PBF"
fi

# Crop to Chhattisgarh bounding box if osmium-tool is installed, otherwise use full central-zone
if command -v osmium >/dev/null 2>&1; then
  echo "Cropping extract to Chhattisgarh bounding box (80.0,17.7,84.5,24.2)..."
  osmium extract -b 80.0,17.7,84.5,24.2 "$RAW_PBF" -o "$TARGET_PBF" --overwrite
else
  echo "osmium not found; linking central-zone-latest.osm.pbf as ${TARGET_NAME}.osm.pbf"
  cp "$RAW_PBF" "$TARGET_PBF"
fi

echo "Running OSRM MLD pipeline (extract -> partition -> customize)..."
docker run --rm -t -v "$DATA_DIR:/data" "$OSRM_IMAGE" osrm-extract -p /opt/car.lua "/data/${TARGET_NAME}.osm.pbf"
docker run --rm -t -v "$DATA_DIR:/data" "$OSRM_IMAGE" osrm-partition "/data/${TARGET_NAME}.osrm"
docker run --rm -t -v "$DATA_DIR:/data" "$OSRM_IMAGE" osrm-customize "/data/${TARGET_NAME}.osrm"

echo "OSRM data ready in $DATA_DIR"
