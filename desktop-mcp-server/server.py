import os, io, base64, subprocess, shutil, time, threading, json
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
from pathlib import Path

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

# --- Auth middleware (disabled for now - FastMCP API changed)
# class OutlookAuthMiddleware(BaseHTTPMiddleware):
#     async def dispatch(self, request, call_next):
#         auth = request.headers.get("Authorization", "")
#         if not auth.startswith("Bearer ") or not _validate_token(auth[7:].strip()):
#             return JSONResponse({"error": "Unauthorized"}, status_code=401)
#         return await call_next(request)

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

# --- System Management Tools ---

@mcp.tool()
def get_disk_space() -> dict:
    """Get disk space information for all drives."""
    drives = {}
    import string
    for drive in string.ascii_uppercase:
        disk_path = f"{drive}:\\"
        try:
            usage = psutil.disk_usage(disk_path)
            drives[drive] = {
                "total_gb": round(usage.total / (1024**3), 2),
                "used_gb": round(usage.used / (1024**3), 2),
                "free_gb": round(usage.free / (1024**3), 2),
                "percent_used": usage.percent
            }
        except OSError:
            pass
    return drives

@mcp.tool()
def get_folder_sizes(path: str = "C:\\Users\\Gelson\\Downloads", max_depth: int = 2) -> dict:
    """Get sizes of largest folders in a directory."""
    folders = {}
    try:
        for item in Path(path).iterdir():
            if item.is_dir():
                try:
                    size = sum(f.stat().st_size for f in item.rglob('*') if f.is_file())
                    folders[item.name] = round(size / (1024**3), 2)  # GB
                except PermissionError:
                    pass
        sorted_folders = dict(sorted(folders.items(), key=lambda x: x[1], reverse=True))
        return {"path": path, "folders": sorted_folders}
    except Exception as e:
        return {"error": str(e)}

@mcp.tool()
def clean_temp_files() -> dict:
    """Clean temporary files from Windows temp directories."""
    results = {"deleted_files": 0, "freed_gb": 0.0, "errors": []}

    temp_dirs = [
        os.environ.get("TEMP", "C:\\Windows\\Temp"),
        os.environ.get("TMP", "C:\\Windows\\Temp"),
        "C:\\Windows\\Temp",
        str(Path.home() / "AppData" / "Local" / "Temp"),
    ]

    for temp_dir in temp_dirs:
        if not os.path.exists(temp_dir):
            continue
        try:
            for filename in os.listdir(temp_dir):
                file_path = os.path.join(temp_dir, filename)
                try:
                    if os.path.isfile(file_path):
                        size = os.path.getsize(file_path)
                        os.remove(file_path)
                        results["deleted_files"] += 1
                        results["freed_gb"] += size / (1024**3)
                    elif os.path.isdir(file_path):
                        shutil.rmtree(file_path, ignore_errors=True)
                        results["deleted_files"] += 1
                except Exception as e:
                    results["errors"].append(f"{file_path}: {str(e)}")
        except Exception as e:
            results["errors"].append(f"{temp_dir}: {str(e)}")

    results["freed_gb"] = round(results["freed_gb"], 2)
    return results

@mcp.tool()
def clear_recycle_bin() -> str:
    """Empty the recycle bin."""
    try:
        subprocess.run(
            ["powershell", "-Command", "Clear-RecycleBin -Force -Confirm:$false"],
            capture_output=True, timeout=10
        )
        return "Recycle bin emptied successfully"
    except Exception as e:
        return f"Error emptying recycle bin: {str(e)}"

@mcp.tool()
def clear_browser_cache() -> dict:
    """Clear browser cache for common browsers."""
    results = {"cleared": [], "failed": []}

    cache_paths = {
        "Chrome": str(Path.home() / "AppData" / "Local" / "Google" / "Chrome" / "User Data" / "Default" / "Cache"),
        "Edge": str(Path.home() / "AppData" / "Local" / "Microsoft" / "Edge" / "User Data" / "Default" / "Cache"),
        "Firefox": str(Path.home() / "AppData" / "Local" / "Mozilla" / "Firefox"),
    }

    for browser, cache_path in cache_paths.items():
        try:
            if os.path.exists(cache_path):
                shutil.rmtree(cache_path, ignore_errors=True)
                results["cleared"].append(browser)
        except Exception as e:
            results["failed"].append(f"{browser}: {str(e)}")

    return results

@mcp.tool()
def get_memory_usage() -> dict:
    """Get current system memory usage."""
    mem = psutil.virtual_memory()
    return {
        "total_gb": round(mem.total / (1024**3), 2),
        "used_gb": round(mem.used / (1024**3), 2),
        "available_gb": round(mem.available / (1024**3), 2),
        "percent_used": mem.percent
    }

@mcp.tool()
def get_top_processes(limit: int = 10) -> list:
    """Get top processes consuming memory."""
    processes = []
    try:
        for proc in psutil.process_iter(["pid", "name", "memory_percent"]):
            try:
                processes.append({
                    "pid": proc.info["pid"],
                    "name": proc.info["name"],
                    "memory_percent": round(proc.info["memory_percent"], 2)
                })
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
    except Exception:
        pass

    return sorted(processes, key=lambda x: x["memory_percent"], reverse=True)[:limit]

@mcp.tool()
def kill_process(name: str) -> str:
    """Kill a process by name."""
    try:
        subprocess.run(
            ["taskkill", "/IM", name, "/F"],
            capture_output=True, timeout=10
        )
        return f"Killed process: {name}"
    except Exception as e:
        return f"Error killing process: {str(e)}"

@mcp.tool()
def system_health_check() -> dict:
    """Get overall system health status."""
    health = {
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "cpu_percent": psutil.cpu_percent(interval=1),
        "memory": psutil.virtual_memory().percent,
        "disk": psutil.disk_usage("C:\\").percent,
        "warnings": []
    }

    if health["cpu_percent"] > 80:
        health["warnings"].append("High CPU usage")
    if health["memory"] > 80:
        health["warnings"].append("High memory usage")
    if health["disk"] > 90:
        health["warnings"].append("Low disk space (>90% used)")

    # Check for Windows updates
    try:
        result = subprocess.run(
            ["powershell", "-Command", "(Get-WmiObject -Class Win32_QuickFixEngineering).Count"],
            capture_output=True, text=True, timeout=5
        )
        health["windows_updates_installed"] = int(result.stdout.strip()) if result.stdout else "Unknown"
    except:
        health["windows_updates_installed"] = "Unknown"

    return health

@mcp.tool()
def find_duplicate_files(path: str = "C:\\Users\\Gelson\\Downloads", min_size_mb: int = 1) -> dict:
    """Find duplicate files in a directory by size and hash."""
    duplicates = {}
    file_hashes = {}
    min_size = min_size_mb * (1024**2)

    try:
        for root, dirs, files in os.walk(path):
            for file in files:
                file_path = os.path.join(root, file)
                try:
                    if os.path.getsize(file_path) >= min_size:
                        # Quick hash of first and last chunk
                        with open(file_path, "rb") as f:
                            first_chunk = f.read(8192)
                            f.seek(-min(8192, os.path.getsize(file_path)), 2)
                            last_chunk = f.read(8192)
                            hash_key = hash((first_chunk, last_chunk))

                        if hash_key not in file_hashes:
                            file_hashes[hash_key] = []
                        file_hashes[hash_key].append(file_path)
                except:
                    pass

        # Filter to only duplicates
        for hash_key, files in file_hashes.items():
            if len(files) > 1:
                duplicates[str(hash_key)] = files

        return {"duplicates_found": len(duplicates), "duplicate_groups": duplicates}
    except Exception as e:
        return {"error": str(e)}

@mcp.tool()
def check_disk_errors() -> str:
    """Check disk for errors (runs CHKDSK)."""
    try:
        result = subprocess.run(
            ["powershell", "-Command", "Repair-Volume -DriveLetter C -OfflineScanAndFix -Verbose"],
            capture_output=True, text=True, timeout=60
        )
        return result.stdout + result.stderr
    except Exception as e:
        return f"Error checking disk: {str(e)}"

@mcp.tool()
def get_startup_programs() -> list:
    """Get list of startup programs."""
    try:
        result = subprocess.run(
            ["wmic", "startup", "list", "brief"],
            capture_output=True, text=True, timeout=10
        )
        return result.stdout.split("\n")[:20]  # First 20 lines
    except Exception as e:
        return [f"Error: {str(e)}"]

if __name__ == "__main__":
    mcp.run(transport="sse")
