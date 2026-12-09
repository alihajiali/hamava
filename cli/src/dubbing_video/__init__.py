"""Persian university lecture video dubbing pipeline powered by Gemini."""

from cli.src.dubbing_video.cli import main
from cli.src.dubbing_video.config import ChunkScript, DubSegment, DubbingConfig, GlossaryTerm, LectureGlossary
from cli.src.dubbing_video.pipeline import DubbingResult, run_dubbing_pipeline

__all__ = [
    "ChunkScript",
    "DubSegment",
    "DubbingConfig",
    "DubbingResult",
    "GlossaryTerm",
    "LectureGlossary",
    "main",
    "run_dubbing_pipeline",
]
