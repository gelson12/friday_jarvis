import os, io, base64, subprocess, shutil, time, threading
from dotenv import load_dotenv
import mss
from PIL import Image
import pyautogui
import pygetwindow as gw
import psutil
import msal
from mcp.server.fastmcp import FastMCP
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

load_dotenv()
pyautogui.FAILSAFE = False

# --- Outlook OAuth token store ---
_token_store = {
    "access_token": os.environ.get("OUTLOOK_ACCESS_TOKEN", ""),
    "refresh_token": os.environ.get("OUTLOOK_REFRESH_TOKEN", ""),
    "expires_at": time.time() + 3600,
}
_lock = threading.Lock()

def _refresh_token():
    """Refresh Outlook access token using MSAL."""
    app = msal.PublicClientApplication(
        os.environ.get("OUTLOOK_CLIENT_ID", ""),
        authority="https://login.microsoftonline.com/consumers"
    )
    result = app.acquire_token_by_refresh_token(
        _token_store["refresh_token"],
        scopes=["https://graph.microsoft.com/.default"]
    )
    if "access_token" in result:
        with _lock:
            _token_store["access_token"] = result["access_token"]
            _token_store["expires_at"] = time.time() + result.get("expires_in", 3600)
            if "refresh_token" in result:
                _token_store["refresh_token"] = result["refresh_token"]

def _validate_token(incoming: str) -> bool:
    """Validate incoming Bearer token against stored access token."""
    with _lock:
        if time.time() > _token_store["expires_at"] - 60:
            _refresh_token()
        return incoming == _token_store["access_token"]

# --- FastMCP server ---
mcp = FastMCP("jarvis-desktop", host="0.0.0.0", port=8500)

# --- Auth middleware ---
class OutlookAuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer ") or not _validate_token(auth[7:].strip()):
            return JSONResponse({"error": "Unauthorized"}, status_code=401)
        return await call_next(request)

mcp.app.add_middleware(OutlookAuthMiddleware)

# --- Desktop tools ---
@mcp.tool()
def open_folder(path: str) -> str:
    """Open Windows Explorer at the given path."""
    subprocess.Popen(["explorer.exe", path])
    return f"Opened Explorer at {path}"

@mcp.tool()
def launch_app(name: str, args: list = None) -> str:
    """Launch an application by name or full path."""
    if args is None:
        args = []
    exe = shutil.which(name) or name
    proc = subprocess.Popen([exe] + args)
    return f"Launched '{name}' with PID {proc.pid}"

@mcp.tool()
def screenshot() -> str:
    """Take a full desktop screenshot. Returns base64 PNG."""
    with mss.mss() as sct:
        shot = sct.grab(sct.monitors[0])
        img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
        buf = io.BytesIO()
        img.thumbnail((1280, 720))
        img.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode()

@mcp.tool()
def mouse_click(x: int, y: int, button: str = "left") -> str:
    """Click mouse at screen coordinates (x, y)."""
    pyautogui.click(x=x, y=y, button=button)
    return f"Clicked {button} at ({x}, {y})"

@mcp.tool()
def keyboard_type(text: str) -> str:
    """Type text using keyboard."""
    pyautogui.typewrite(text, interval=0.05)
    return f"Typed: {text}"

@mcp.tool()
def hotkey(*keys: str) -> str:
    """Press a keyboard shortcut (e.g. 'ctrl', 'c')."""
    pyautogui.hotkey(*keys)
    return f"Pressed: {'+'.join(keys)}"

@mcp.tool()
def list_windows() -> list:
    """List all visible open windows."""
    return [{"title": w.title, "minimized": w.isMinimized}
            for w in gw.getAllWindows() if w.title.strip()]

@mcp.tool()
def close_app(title: str) -> str:
    """Close a window matching the given title."""
    wins = gw.getWindowsWithTitle(title)
    for w in wins:
        w.close()
    return f"Closed {len(wins)} window(s) matching '{title}'"

@mcp.tool()
def run_powershell(command: str) -> str:
    """Run a PowerShell command and return output."""
    result = subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-Command", command],
        capture_output=True, text=True, timeout=30
    )
    return (result.stdout + result.stderr).strip() or "(no output)"

@mcp.tool()
def open_url(url: str) -> str:
    """Open a URL in the default browser."""
    subprocess.Popen(["cmd", "/c", "start", "", url], shell=False)
    return f"Opened {url} in default browser"

if __name__ == "__main__":
    mcp.run(transport="sse")
