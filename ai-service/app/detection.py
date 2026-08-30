import io
import threading

import torch
from PIL import Image
from torchvision.models.detection import (
    FasterRCNN_ResNet50_FPN_Weights,
    fasterrcnn_resnet50_fpn,
)
from torchvision.transforms import functional as F

from app.config import settings
from app.schemas import BoundingBox, Detection

_model = None
_model_lock = threading.Lock()


def _get_model():
    """Lazily loads the pretrained Faster R-CNN model on first request.

    Loaded once per process and reused — instantiating it per-request would
    reload the weights (and re-pay the CPU warmup cost) on every call.
    """
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                weights = FasterRCNN_ResNet50_FPN_Weights.DEFAULT
                model = fasterrcnn_resnet50_fpn(weights=weights)
                model.eval()
                _model = model
    return _model


def _resize_if_needed(image: Image.Image) -> tuple[Image.Image, float]:
    """Downscales very large photos before inference to keep CPU latency reasonable.

    Returns the (possibly resized) image and the scale factor applied, so
    bounding boxes can be mapped back to the original image's coordinates.
    """
    max_dim = settings.max_image_dimension
    width, height = image.size
    largest = max(width, height)
    if largest <= max_dim:
        return image, 1.0

    scale = max_dim / largest
    new_size = (round(width * scale), round(height * scale))
    return image.resize(new_size, Image.BILINEAR), scale


def detect_objects(image_bytes: bytes) -> list[Detection]:
    image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    resized, scale = _resize_if_needed(image)

    tensor = F.to_tensor(resized)

    model = _get_model()
    with torch.no_grad():
        output = model([tensor])[0]

    detections: list[Detection] = []
    for box, score in zip(output["boxes"], output["scores"]):
        confidence = float(score)
        if confidence < settings.confidence_threshold:
            continue

        xmin, ymin, xmax, ymax = [float(v) / scale for v in box.tolist()]
        detections.append(
            Detection(
                id=len(detections) + 1,
                bbox=BoundingBox(
                    x=round(xmin),
                    y=round(ymin),
                    width=round(xmax - xmin),
                    height=round(ymax - ymin),
                ),
                confidence=round(confidence, 4),
            )
        )

    return detections
