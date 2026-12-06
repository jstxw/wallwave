"""Bounded subset of the shared browser SceneConfig used by the RT solver."""
from typing import Annotated, Literal
from pydantic import BaseModel, Field, ConfigDict

Coordinate = Annotated[float, Field(ge=-100, le=100, allow_inf_nan=False)]
Angle = Annotated[float, Field(ge=-6.284, le=6.284, allow_inf_nan=False)]
Dimension = Annotated[float, Field(gt=0, le=100, allow_inf_nan=False)]

class WallSegment(BaseModel):
    """One box of a multi-piece wall, in the wall's own frame (x = thickness, y = up, z = along the wall)."""
    position: tuple[Coordinate, Coordinate, Coordinate]
    dimensions: tuple[Dimension, Dimension, Dimension]

class SceneObject(BaseModel):
    position: tuple[Coordinate, Coordinate, Coordinate]
    rotation: tuple[Angle, Angle, Angle]
    dimensions: tuple[Dimension, Dimension, Dimension]
    segments: list[WallSegment] | None = Field(default=None, max_length=8)

class Objects(BaseModel):
    tx: SceneObject
    rx: SceneObject
    wall: SceneObject

class Wall(BaseModel):
    enabled: bool = True

class SceneConfig(BaseModel):
    version: Literal[1]
    frequencyGHz: float = Field(ge=1, le=100, allow_inf_nan=False)
    objects: Objects
    wall: Wall

class Settings(BaseModel):
    model_config = ConfigDict(extra='forbid')
    wallMaterial: Literal['plasterboard', 'concrete', 'glass', 'wood'] = 'plasterboard'
    maxDepth: int = Field(default=3, ge=0, le=5)
    samplesPerSource: int = Field(default=10000, ge=100, le=100000)
    seed: int = Field(default=42, ge=0, le=2147483647)
    refraction: bool = True
    fieldProbes: bool = True

class SolveRequest(BaseModel):
    scene: SceneConfig
    settings: Settings = Field(default_factory=Settings)
