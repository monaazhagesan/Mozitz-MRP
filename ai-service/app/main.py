from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, status
from fastapi.responses import JSONResponse

from app.detection import detect_objects
from app.schemas import CountResponse
from app.security import verify_internal_key

app = FastAPI(
    title="MYMRP AI Inventory Counter",
    description=(
        "Self-hosted AI service for warehouse image object detection. "
        "Detects candidate items in an uploaded photo and returns bounding "
        "boxes, a count, and confidence scores. Does not identify items, "
        "does not touch MYMRP's inventory data, and never writes to MySQL."
    ),
    version="0.1.0",
)

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}


@app.post(
    "/api/v1/count",
    response_model=CountResponse,
    dependencies=[Depends(verify_internal_key)],
)
async def count(image: UploadFile = File(...)) -> CountResponse:
    if image.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported content type: {image.content_type}",
        )

    image_bytes = await image.read()
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds the 10MB upload limit.",
        )

    try:
        detections = detect_objects(image_bytes)
    except Exception as exc:  # noqa: BLE001 - surface as a clean 422 to the caller
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Could not process image: {exc}",
        ) from exc

    return CountResponse(success=True, count=len(detections), detections=detections)


@app.exception_handler(HTTPException)
async def http_exception_handler(request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "error": exc.detail},
    )
