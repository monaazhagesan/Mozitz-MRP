from pydantic import BaseModel


class BoundingBox(BaseModel):
    x: int
    y: int
    width: int
    height: int


class Detection(BaseModel):
    id: int
    bbox: BoundingBox
    confidence: float


class CountResponse(BaseModel):
    success: bool
    count: int
    detections: list[Detection]


class ErrorResponse(BaseModel):
    success: bool = False
    error: str
