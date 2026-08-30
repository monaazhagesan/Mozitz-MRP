# MYMRP AI Inventory Counter — AI Service (Phase 1 POC)

Self-hosted FastAPI service that detects candidate items in a warehouse photo
and returns bounding boxes, a count, and confidence scores. It does not
identify items, does not call any third-party AI API, and never touches
MySQL — Laravel remains the source of truth for inventory.

## Setup

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
```

The first request downloads pretrained Faster R-CNN (ResNet-50 FPN) weights
from PyTorch's model hub (~160MB) and caches them locally.

## Run

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

## Configure

Environment variables (all optional, prefixed `AI_COUNT_`):

| Variable | Default | Purpose |
|---|---|---|
| `AI_COUNT_INTERNAL_API_KEY` | *(empty)* | Shared secret Laravel must send as `X-Internal-Api-Key`. Leave unset for local dev. |
| `AI_COUNT_CONFIDENCE_THRESHOLD` | `0.5` | Minimum detection confidence to include in the response. |
| `AI_COUNT_MAX_IMAGE_DIMENSION` | `1600` | Images larger than this (longest side, px) are downscaled before inference to keep CPU latency reasonable. |

## Endpoint

`POST /api/v1/count` — multipart form, field `image` (jpeg/png/webp, ≤10MB).

```json
{
  "success": true,
  "count": 12,
  "detections": [
    { "id": 1, "bbox": { "x": 100, "y": 150, "width": 120, "height": 180 }, "confidence": 0.94 }
  ]
}
```

## Scope (Phase 1)

This is a generic object detector — it finds "things" in the photo, it does
not yet know which MYMRP item those things are. Similarity matching against
a user-selected example product, and item-code matching, are later phases.
