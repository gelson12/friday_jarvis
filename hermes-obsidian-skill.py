#!/usr/bin/env python3
"""
Hermes Agent Skill: Obsidian Mind Integration

Allows Hermes to:
- List notes in vault
- Read/search notes
- Create/update notes
- Delete notes
- Integrate with task system
"""

import httpx
import json
from typing import Optional, List, Dict

# Obsidian Mind API
OBSIDIAN_API = "https://obsidian-mind-production.up.railway.app/api"
VAULT_SYNC_ENABLED = True


class ObsidianClient:
    """Client for Obsidian Mind REST API"""

    def __init__(self, base_url: str = OBSIDIAN_API, timeout: int = 10):
        self.base_url = base_url
        self.timeout = timeout
        self.client = httpx.Client(base_url=base_url, timeout=timeout)

    def list_vault(self) -> Dict:
        """List all notes in vault"""
        response = self.client.get("/vault")
        response.raise_for_status()
        return response.json()

    def read_note(self, path: str) -> Dict:
        """Read a specific note"""
        response = self.client.get(f"/notes/{path}")
        response.raise_for_status()
        return response.json()

    def create_note(self, path: str, content: str) -> Dict:
        """Create or update a note"""
        response = self.client.post(f"/notes/{path}", json={"content": content})
        response.raise_for_status()
        return response.json()

    def delete_note(self, path: str) -> Dict:
        """Delete a note"""
        response = self.client.delete(f"/notes/{path}")
        response.raise_for_status()
        return response.json()

    def search(self, query: str) -> Dict:
        """Search notes"""
        response = self.client.get("/search", params={"q": query})
        response.raise_for_status()
        return response.json()

    def health(self) -> Dict:
        """Check API health"""
        response = self.client.get("/health")
        response.raise_for_status()
        return response.json()

    def close(self):
        """Close client"""
        self.client.close()


# Hermes skill tools
def obsidian_list_notes() -> str:
    """
    List all notes in the Obsidian vault.

    Returns:
        JSON with list of note files and count
    """
    client = ObsidianClient()
    try:
        result = client.list_vault()
        return json.dumps(result, indent=2)
    finally:
        client.close()


def obsidian_search_notes(query: str) -> str:
    """
    Search for notes containing a query string.

    Args:
        query: Search term

    Returns:
        JSON with matching notes and context lines
    """
    client = ObsidianClient()
    try:
        result = client.search(query)
        return json.dumps(result, indent=2)
    finally:
        client.close()


def obsidian_read_note(path: str) -> str:
    """
    Read the full content of a note.

    Args:
        path: Note path (e.g. "my-notes/project" or "tasks/urgent")

    Returns:
        JSON with note path and markdown content
    """
    client = ObsidianClient()
    try:
        result = client.read_note(path)
        return json.dumps(result, indent=2)
    finally:
        client.close()


def obsidian_create_note(path: str, content: str) -> str:
    """
    Create or update a note in the vault.

    Args:
        path: Note path (e.g. "my-notes/project")
        content: Markdown content for the note

    Returns:
        JSON confirmation
    """
    client = ObsidianClient()
    try:
        result = client.create_note(path, content)
        return json.dumps(result, indent=2)
    finally:
        client.close()


def obsidian_delete_note(path: str) -> str:
    """
    Delete a note from the vault.

    Args:
        path: Note path

    Returns:
        JSON confirmation
    """
    client = ObsidianClient()
    try:
        result = client.delete_note(path)
        return json.dumps(result, indent=2)
    finally:
        client.close()


def obsidian_sync_task_to_note(task_id: str, task_description: str, task_type: str, task_status: str = "pending") -> str:
    """
    Create an Obsidian note from a Ruflo task.

    Args:
        task_id: Ruflo task ID
        task_description: Task description
        task_type: Task type (implementation, bug-fix, etc.)
        task_status: Current task status

    Returns:
        JSON confirmation of note creation
    """
    content = f"""# Task: {task_description}

**Type:** {task_type}
**Status:** {task_status}
**Task ID:** {task_id}
**Source:** Synced from Ruflo

## Details

Task automatically synced from Ruflo task delegation system.

## Progress

Progress: 0%

---
*Created by Hermes Agent*
"""

    client = ObsidianClient()
    try:
        result = client.create_note(f"ruflo-tasks/{task_id}", content)
        return json.dumps(result, indent=2)
    finally:
        client.close()


def obsidian_health_check() -> str:
    """
    Check if Obsidian Mind API is healthy.

    Returns:
        JSON with API status
    """
    client = ObsidianClient()
    try:
        result = client.health()
        return json.dumps(result, indent=2)
    finally:
        client.close()


# Skill metadata for Hermes registration
SKILL_NAME = "obsidian-mind"
SKILL_VERSION = "1.0.0"
SKILL_DESCRIPTION = "Integration with Obsidian Mind knowledge management system"

TOOLS = [
    {
        "name": "obsidian_list_notes",
        "description": "List all notes in the Obsidian vault",
        "function": obsidian_list_notes,
        "args": [],
    },
    {
        "name": "obsidian_search_notes",
        "description": "Search for notes containing a query string",
        "function": obsidian_search_notes,
        "args": [{"name": "query", "type": "string", "description": "Search term"}],
    },
    {
        "name": "obsidian_read_note",
        "description": "Read the full content of a note",
        "function": obsidian_read_note,
        "args": [{"name": "path", "type": "string", "description": "Note path (e.g. 'my-notes/project')"}],
    },
    {
        "name": "obsidian_create_note",
        "description": "Create or update a note in the vault",
        "function": obsidian_create_note,
        "args": [
            {"name": "path", "type": "string", "description": "Note path"},
            {"name": "content", "type": "string", "description": "Markdown content"},
        ],
    },
    {
        "name": "obsidian_delete_note",
        "description": "Delete a note from the vault",
        "function": obsidian_delete_note,
        "args": [{"name": "path", "type": "string", "description": "Note path"}],
    },
    {
        "name": "obsidian_sync_task_to_note",
        "description": "Create an Obsidian note from a Ruflo task",
        "function": obsidian_sync_task_to_note,
        "args": [
            {"name": "task_id", "type": "string", "description": "Ruflo task ID"},
            {"name": "task_description", "type": "string", "description": "Task description"},
            {"name": "task_type", "type": "string", "description": "Task type (implementation, bug-fix, etc.)"},
            {"name": "task_status", "type": "string", "description": "Task status (default: pending)"},
        ],
    },
    {
        "name": "obsidian_health_check",
        "description": "Check if Obsidian Mind API is healthy",
        "function": obsidian_health_check,
        "args": [],
    },
]


if __name__ == "__main__":
    print(f"\n{SKILL_NAME} v{SKILL_VERSION}")
    print(f"{SKILL_DESCRIPTION}\n")
    print("Available tools:")
    for tool in TOOLS:
        print(f"  • {tool['name']}: {tool['description']}")
