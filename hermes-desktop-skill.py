#!/usr/bin/env python3
"""
Hermes Agent Skill: Desktop MCP Server Integration

Allows Hermes to:
- Take screenshots
- Control mouse and keyboard
- Launch applications
- Send keyboard shortcuts
- Automate local desktop tasks

Note: Requires Desktop MCP Server to be:
1. Running locally (port 8500), OR
2. Exposed via Cloudflared tunnel (jarvis-win.domain.com)
"""

import httpx
import json
import base64
import os
from typing import Optional, Tuple

# Desktop MCP Server endpoint
DESKTOP_API_LOCAL = "http://localhost:8500"
DESKTOP_API_TUNNEL = os.getenv("DESKTOP_MCP_URL", DESKTOP_API_LOCAL)


class DesktopClient:
    """Client for Desktop MCP Server"""

    def __init__(self, base_url: str = DESKTOP_API_TUNNEL, timeout: int = 30):
        self.base_url = base_url
        self.timeout = timeout
        self.client = httpx.Client(base_url=base_url, timeout=timeout)

    def screenshot(self) -> Tuple[str, str]:
        """
        Take a full desktop screenshot.

        Returns:
            Tuple of (mime_type, base64_encoded_data)
        """
        response = self.client.post("/tools/screenshot")
        response.raise_for_status()
        result = response.json()

        # Return base64-encoded PNG
        return ("image/png;base64", result.get("result", ""))

    def mouse_click(self, x: int, y: int, button: str = "left") -> str:
        """
        Click mouse at screen coordinates.

        Args:
            x: X coordinate
            y: Y coordinate
            button: Mouse button (left, right, middle)

        Returns:
            Confirmation message
        """
        response = self.client.post(
            "/tools/mouse_click",
            json={"x": x, "y": y, "button": button}
        )
        response.raise_for_status()
        return response.json().get("result", "Click executed")

    def keyboard_type(self, text: str, interval: float = 0.05) -> str:
        """
        Type text using keyboard.

        Args:
            text: Text to type
            interval: Delay between keystrokes (seconds)

        Returns:
            Confirmation message
        """
        response = self.client.post(
            "/tools/keyboard_type",
            json={"text": text, "interval": interval}
        )
        response.raise_for_status()
        return response.json().get("result", f"Typed: {text}")

    def hotkey(self, *keys: str) -> str:
        """
        Send keyboard hotkey combination.

        Args:
            *keys: Keys to press together (e.g. "ctrl", "shift", "s")

        Returns:
            Confirmation message
        """
        response = self.client.post(
            "/tools/hotkey",
            json={"keys": list(keys)}
        )
        response.raise_for_status()
        return response.json().get("result", f"Hotkey sent: {'+'.join(keys)}")

    def launch_app(self, name: str, args: Optional[list] = None) -> str:
        """
        Launch an application.

        Args:
            name: App name or full path
            args: Optional command-line arguments

        Returns:
            Confirmation message with PID
        """
        response = self.client.post(
            "/tools/launch_app",
            json={"name": name, "args": args or []}
        )
        response.raise_for_status()
        return response.json().get("result", f"Launched: {name}")

    def open_folder(self, path: str) -> str:
        """
        Open Windows Explorer at a folder path.

        Args:
            path: Full folder path

        Returns:
            Confirmation message
        """
        response = self.client.post(
            "/tools/open_folder",
            json={"path": path}
        )
        response.raise_for_status()
        return response.json().get("result", f"Opened: {path}")

    def close(self):
        """Close client"""
        self.client.close()


# Hermes skill tools
def desktop_screenshot() -> str:
    """
    Take a screenshot of the current desktop.

    Returns:
        Base64-encoded PNG image data (can be displayed/saved)
    """
    client = DesktopClient()
    try:
        mime_type, data = client.screenshot()
        return json.dumps({
            "mime_type": mime_type,
            "data": data[:500] + "..." if len(data) > 500 else data,
            "full_data": data
        }, indent=2)
    except httpx.ConnectError:
        return json.dumps({
            "error": "Cannot connect to Desktop MCP Server",
            "url": DESKTOP_API_TUNNEL,
            "help": "Ensure server is running on localhost:8500 or exposed via Cloudflared tunnel"
        }, indent=2)
    finally:
        client.close()


def desktop_click_mouse(x: int, y: int, button: str = "left") -> str:
    """
    Click the mouse at specific screen coordinates.

    Args:
        x: X coordinate (pixels from left)
        y: Y coordinate (pixels from top)
        button: Mouse button to click (left, right, middle)

    Returns:
        Confirmation of click
    """
    client = DesktopClient()
    try:
        result = client.mouse_click(x, y, button)
        return json.dumps({"success": True, "message": result}, indent=2)
    except Exception as e:
        return json.dumps({"success": False, "error": str(e)}, indent=2)
    finally:
        client.close()


def desktop_type_text(text: str) -> str:
    """
    Type text on the keyboard.

    Args:
        text: Text to type

    Returns:
        Confirmation of text typed
    """
    client = DesktopClient()
    try:
        result = client.keyboard_type(text)
        return json.dumps({"success": True, "message": result}, indent=2)
    except Exception as e:
        return json.dumps({"success": False, "error": str(e)}, indent=2)
    finally:
        client.close()


def desktop_send_hotkey(*keys: str) -> str:
    """
    Send a keyboard hotkey combination.

    Args:
        *keys: Keys to press (e.g. "ctrl", "shift", "s" for Ctrl+Shift+S)

    Returns:
        Confirmation of hotkey sent
    """
    client = DesktopClient()
    try:
        if not keys:
            return json.dumps({"error": "No keys specified"}, indent=2)

        result = client.hotkey(*keys)
        return json.dumps({"success": True, "message": result, "keys": list(keys)}, indent=2)
    except Exception as e:
        return json.dumps({"success": False, "error": str(e)}, indent=2)
    finally:
        client.close()


def desktop_launch_app(app_name: str, args: Optional[list] = None) -> str:
    """
    Launch an application.

    Args:
        app_name: Application name (e.g. 'notepad', 'code', 'chrome') or full path
        args: Optional command-line arguments

    Returns:
        Confirmation with process ID
    """
    client = DesktopClient()
    try:
        result = client.launch_app(app_name, args)
        return json.dumps({"success": True, "message": result}, indent=2)
    except Exception as e:
        return json.dumps({"success": False, "error": str(e)}, indent=2)
    finally:
        client.close()


def desktop_open_folder(folder_path: str) -> str:
    """
    Open Windows Explorer at a folder location.

    Args:
        folder_path: Full path to folder (e.g. "C:\\Users\\Documents")

    Returns:
        Confirmation of folder opened
    """
    client = DesktopClient()
    try:
        result = client.open_folder(folder_path)
        return json.dumps({"success": True, "message": result}, indent=2)
    except Exception as e:
        return json.dumps({"success": False, "error": str(e)}, indent=2)
    finally:
        client.close()


# Skill metadata for Hermes registration
SKILL_NAME = "desktop-mcp"
SKILL_VERSION = "1.0.0"
SKILL_DESCRIPTION = "Local desktop automation via Desktop MCP Server"

TOOLS = [
    {
        "name": "desktop_screenshot",
        "description": "Take a screenshot of the current desktop",
        "function": desktop_screenshot,
        "args": [],
    },
    {
        "name": "desktop_click_mouse",
        "description": "Click the mouse at specific coordinates",
        "function": desktop_click_mouse,
        "args": [
            {"name": "x", "type": "integer", "description": "X coordinate (pixels from left)"},
            {"name": "y", "type": "integer", "description": "Y coordinate (pixels from top)"},
            {"name": "button", "type": "string", "description": "Mouse button (left, right, middle)"},
        ],
    },
    {
        "name": "desktop_type_text",
        "description": "Type text using the keyboard",
        "function": desktop_type_text,
        "args": [{"name": "text", "type": "string", "description": "Text to type"}],
    },
    {
        "name": "desktop_send_hotkey",
        "description": "Send a keyboard hotkey combination (e.g. ctrl+s, alt+tab)",
        "function": desktop_send_hotkey,
        "args": [
            {"name": "keys", "type": "string", "description": "Keys to press separated by +, or as separate args"},
        ],
    },
    {
        "name": "desktop_launch_app",
        "description": "Launch an application",
        "function": desktop_launch_app,
        "args": [
            {"name": "app_name", "type": "string", "description": "App name or full path"},
            {"name": "args", "type": "array", "description": "Optional command-line arguments"},
        ],
    },
    {
        "name": "desktop_open_folder",
        "description": "Open Windows Explorer at a folder",
        "function": desktop_open_folder,
        "args": [{"name": "folder_path", "type": "string", "description": "Full folder path"}],
    },
]


if __name__ == "__main__":
    print(f"\n{SKILL_NAME} v{SKILL_VERSION}")
    print(f"{SKILL_DESCRIPTION}\n")
    print(f"API Endpoint: {DESKTOP_API_TUNNEL}\n")
    print("Available tools:")
    for tool in TOOLS:
        print(f"  • {tool['name']}: {tool['description']}")
    print("\nSetup Instructions:")
    print("  1. Ensure Desktop MCP Server is running: http://localhost:8500")
    print("  2. Or expose via Cloudflared: set DESKTOP_MCP_URL=https://your-tunnel-url")
    print("  3. Place this file in Hermes skills directory")
    print("  4. Run 'hermes tools' to enable this skill")
