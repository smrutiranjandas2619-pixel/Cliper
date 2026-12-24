from typing import Literal
from pydantic import BaseModel, Field, field_validator


class AudioTrackOption(BaseModel):
    id: str
    label: str
    language: str
    is_original: bool = False
    format_id: str | None = None


class QualityOption(BaseModel):
    label: str  # e.g. "360p", "480p", "720p", "1080p", "1440p", "4K"
    height: int
    has_60fps: bool = False


class SubtitleOption(BaseModel):
    code: str
    label: str
    is_auto: bool = False


class VideoInfoRequest(BaseModel):
    url: str = Field(..., min_length=5, max_length=2000)


class VideoInfoResponse(BaseModel):
    video_id: str
    title: str
    uploader: str
    duration: int
    thumbnail: str
    webpage_url: str
    platform: str = "youtube"
    embed_url: str | None = None
    is_live: bool = False
    audio_tracks: list[AudioTrackOption]
    qualities: list[QualityOption]
    formats: list[Literal["mp4", "webm", "mp3"]]
    subtitles: list[SubtitleOption]


class ClipSegment(BaseModel):
    label: str = Field(default="Clip 1", max_length=60)
    start_seconds: float = Field(..., ge=0)
    end_seconds: float = Field(..., gt=0)

    @field_validator("end_seconds")
    @classmethod
    def check_end_after_start(cls, v: float, info):
        start = info.data.get("start_seconds", 0)
        if v <= start:
            raise ValueError("End time must be greater than start time.")
        return v


class ClipRequest(BaseModel):
    url: str = Field(..., min_length=5, max_length=2000)
    segments: list[ClipSegment] = Field(..., min_length=1, max_length=200)
    audio_language: str = Field(default="original")
    quality: str = Field(default="1080p")
    format: Literal["mp4", "webm", "mp3"] = Field(default="mp4")
    aspect_ratio: Literal["original", "9:16", "1:1", "16:9"] = Field(default="original")
    overlay_text: str | None = Field(default=None, max_length=120)
    overlay_position: Literal["top", "center", "bottom"] = Field(default="bottom")
    overlay_style: Literal["shadow", "box", "yellow"] = Field(default="shadow")
    overlay_size: Literal["sm", "md", "lg"] = Field(default="md")
    include_subtitles: bool = False
    subtitle_language: str | None = None
    confirmed_rights: bool = True


class ClipFileResult(BaseModel):
    index: int
    label: str
    filename: str
    file_size_bytes: int
    duration_seconds: float
    download_url: str
    preview_url: str
    subtitle_url: str | None = None


class JobStatusResponse(BaseModel):
    job_id: str
    status: Literal["queued", "fetching", "trimming", "encoding", "completed", "failed"]
    progress: int = Field(..., ge=0, le=100)
    message: str
    video_title: str | None = None
    video_id: str | None = None
    format: str | None = None
    quality: str | None = None
    aspect_ratio: str | None = None
    created_at: str
    expires_at: str
    results: list[ClipFileResult] = []
    zip_download_url: str | None = None
    error: str | None = None
