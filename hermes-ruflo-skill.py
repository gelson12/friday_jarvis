#!/usr/bin/env python3
"""
Hermes Agent Skill: Ruflo Task System Integration

Allows Hermes to:
- Create tasks
- List and search tasks
- Update task status
- Assign tasks to agents
- Sync tasks with Obsidian notes
"""

import subprocess
import json
import os
from pathlib import Path
from typing import Optional, List, Dict

RUFLO_HOME = os.getenv("RUFLO_HOME", str(Path.home() / ".claude" / "ruflo"))
RUFLO_CLI = os.path.join(RUFLO_HOME, "bin", "cli.js")


class RufloClient:
    """Client for Ruflo task system"""

    def __init__(self, ruflo_home: str = RUFLO_HOME):
        self.ruflo_home = ruflo_home
        self.cli = os.path.join(ruflo_home, "bin", "cli.js")

    def run_command(self, *args) -> Dict:
        """
        Run a Ruflo CLI command and return JSON result.

        Args:
            *args: Command arguments

        Returns:
            Parsed JSON output
        """
        try:
            cmd = ["node", self.cli] + list(args)
            result = subprocess.run(
                cmd,
                cwd=self.ruflo_home,
                capture_output=True,
                text=True,
                timeout=30
            )

            # Parse output as JSON or return as text
            try:
                return json.loads(result.stdout)
            except json.JSONDecodeError:
                return {
                    "output": result.stdout,
                    "error": result.stderr if result.stderr else None,
                    "returncode": result.returncode
                }
        except subprocess.TimeoutExpired:
            return {"error": "Command timeout"}
        except Exception as e:
            return {"error": str(e)}

    def create_task(self, task_type: str, description: str, priority: str = "normal") -> Dict:
        """Create a new task"""
        return self.run_command("task", "create", "--type", task_type, "--description", description)

    def list_tasks(self) -> Dict:
        """List all tasks"""
        return self.run_command("task", "list")

    def get_task(self, task_id: str) -> Dict:
        """Get task details"""
        return self.run_command("task", "show", task_id)

    def update_task_status(self, task_id: str, status: str) -> Dict:
        """Update task status"""
        return self.run_command("task", "status", task_id, status)

    def assign_task(self, task_id: str, agent: str) -> Dict:
        """Assign task to agent"""
        return self.run_command("task", "assign", task_id, "--agent", agent)


# Hermes skill tools
def ruflo_create_task(task_type: str, description: str) -> str:
    """
    Create a new Ruflo task.

    Args:
        task_type: Task type (implementation, bug-fix, refactoring, testing, documentation, research, review, optimization, security, custom)
        description: Task description

    Returns:
        JSON confirmation with task ID
    """
    client = RufloClient()
    result = client.create_task(task_type, description)
    return json.dumps(result, indent=2)


def ruflo_list_tasks() -> str:
    """
    List all Ruflo tasks with status.

    Returns:
        JSON table of tasks
    """
    client = RufloClient()
    result = client.list_tasks()
    return json.dumps(result, indent=2)


def ruflo_get_task_status(task_id: str) -> str:
    """
    Get detailed information about a specific task.

    Args:
        task_id: Task ID to query

    Returns:
        JSON with task details
    """
    client = RufloClient()
    result = client.get_task(task_id)
    return json.dumps(result, indent=2)


def ruflo_update_status(task_id: str, status: str) -> str:
    """
    Update a task's status.

    Args:
        task_id: Task ID
        status: New status (pending, in_progress, completed, failed, cancelled)

    Returns:
        JSON confirmation
    """
    client = RufloClient()
    result = client.update_task_status(task_id, status)
    return json.dumps(result, indent=2)


def ruflo_assign_to_agent(task_id: str, agent: str) -> str:
    """
    Assign a task to an agent.

    Args:
        task_id: Task ID
        agent: Agent name (coder, analyst, reviewer, optimizer, security-auditor)

    Returns:
        JSON confirmation
    """
    client = RufloClient()
    result = client.assign_task(task_id, agent)
    return json.dumps(result, indent=2)


def ruflo_create_and_delegate(task_type: str, description: str, agent: str) -> str:
    """
    Create a task and immediately assign it to an agent.

    Args:
        task_type: Task type
        description: Task description
        agent: Agent to assign to

    Returns:
        JSON confirmation
    """
    client = RufloClient()

    # Create task
    create_result = client.create_task(task_type, description)

    if "error" in create_result:
        return json.dumps(create_result, indent=2)

    # Extract task ID (format varies by output)
    task_id = None
    if "ID" in str(create_result):
        # Try to find task ID in output
        output_str = json.dumps(create_result)
        if "task-" in output_str:
            for word in output_str.split():
                if word.startswith("task-"):
                    task_id = word.strip('",')
                    break

    if not task_id:
        return json.dumps({
            "created": create_result,
            "note": "Task created but could not extract ID for assignment"
        }, indent=2)

    # Assign task
    assign_result = client.assign_task(task_id, agent)

    return json.dumps({
        "created": create_result,
        "task_id": task_id,
        "assigned": assign_result
    }, indent=2)


# Skill metadata for Hermes registration
SKILL_NAME = "ruflo-tasks"
SKILL_VERSION = "1.0.0"
SKILL_DESCRIPTION = "Integration with Ruflo task delegation system"

TOOLS = [
    {
        "name": "ruflo_create_task",
        "description": "Create a new task in Ruflo",
        "function": ruflo_create_task,
        "args": [
            {"name": "task_type", "type": "string", "description": "Task type (implementation, bug-fix, refactoring, testing, documentation, research, review, optimization, security, custom)"},
            {"name": "description", "type": "string", "description": "Task description"},
        ],
    },
    {
        "name": "ruflo_list_tasks",
        "description": "List all tasks in Ruflo system",
        "function": ruflo_list_tasks,
        "args": [],
    },
    {
        "name": "ruflo_get_task_status",
        "description": "Get detailed information about a specific task",
        "function": ruflo_get_task_status,
        "args": [{"name": "task_id", "type": "string", "description": "Task ID"}],
    },
    {
        "name": "ruflo_update_status",
        "description": "Update a task's status",
        "function": ruflo_update_status,
        "args": [
            {"name": "task_id", "type": "string", "description": "Task ID"},
            {"name": "status", "type": "string", "description": "New status (pending, in_progress, completed, failed, cancelled)"},
        ],
    },
    {
        "name": "ruflo_assign_to_agent",
        "description": "Assign a task to an agent",
        "function": ruflo_assign_to_agent,
        "args": [
            {"name": "task_id", "type": "string", "description": "Task ID"},
            {"name": "agent", "type": "string", "description": "Agent (coder, analyst, reviewer, optimizer, security-auditor)"},
        ],
    },
    {
        "name": "ruflo_create_and_delegate",
        "description": "Create a task and immediately assign it to an agent",
        "function": ruflo_create_and_delegate,
        "args": [
            {"name": "task_type", "type": "string", "description": "Task type"},
            {"name": "description", "type": "string", "description": "Task description"},
            {"name": "agent", "type": "string", "description": "Agent to assign to"},
        ],
    },
]


if __name__ == "__main__":
    print(f"\n{SKILL_NAME} v{SKILL_VERSION}")
    print(f"{SKILL_DESCRIPTION}\n")
    print(f"Ruflo Home: {RUFLO_HOME}\n")
    print("Available tools:")
    for tool in TOOLS:
        print(f"  • {tool['name']}: {tool['description']}")
    print("\nSetup Instructions:")
    print("  1. Place this file in Hermes skills directory")
    print("  2. Run 'hermes tools' to enable this skill")
    print("  3. Ensure Ruflo is installed at RUFLO_HOME")
