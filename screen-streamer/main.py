import io, os, time, asyncio, base64
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from PIL import Image
from livekit import api, rtc
from livekit.rtc._proto import video_frame_pb2 as proto_video

app = FastAPI()
_streams: dict[str, dict] = {}

class StreamRequest(BaseModel):
    room_name: str
    jpeg_b64: str

def _generate_token(room: str) -> str:
    """Generate LiveKit access token for the given room."""
    token = api.AccessToken(
        os.environ["LIVEKIT_API_KEY"],
        os.environ["LIVEKIT_API_SECRET"]
    )
    token.with_grants(api.VideoGrants(room_join=True, room=room))
    return token.to_jwt()

@app.get("/health")
def health():
    """Health check endpoint."""
    return {"status": "ok", "active_streams": len(_streams)}

@app.post("/stream")
async def stream_frame(req: StreamRequest):
    """Receive JPEG frame from Hermes, publish to LiveKit as video track."""
    try:
        jpeg_bytes = base64.b64decode(req.jpeg_b64)
        img = Image.open(io.BytesIO(jpeg_bytes)).convert("RGBA").resize((1280, 720))
        raw = bytes(img.tobytes())

        if req.room_name not in _streams:
            room = rtc.Room()
            await room.connect(
                os.environ["LIVEKIT_URL"],
                _generate_token(req.room_name)
            )
            source = rtc.VideoSource(1280, 720, is_screencast=True)
            track = rtc.LocalVideoTrack.create_video_track("hermes-screen", source)
            opts = rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_SCREENSHARE)
            await room.local_participant.publish_track(track, opts)
            _streams[req.room_name] = {"room": room, "source": source}

        frame = rtc.VideoFrame(
            width=1280, height=720,
            type=proto_video.VideoBufferType.RGBA,
            data=raw
        )
        _streams[req.room_name]["source"].capture_frame(
            frame, timestamp_us=int(time.time() * 1_000_000)
        )
        return {"status": "streamed", "room": req.room_name}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/stop")
async def stop_stream(data: dict):
    """Stop streaming for a room."""
    info = _streams.pop(data.get("room_name", ""), None)
    if info:
        await info["room"].disconnect()
        return {"status": "stopped"}
    return {"status": "not_found"}
